import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../client.ts";
import { ensurePersonalSpace } from "../personal-space.ts";
import {
  drafts,
  mailActions,
  mailboxAccess,
  mailboxes,
  mailboxFolders,
  mailDomains,
  members,
  messages,
  personalSpaces,
  threads,
  threadState,
} from "../schema/index.ts";
import { companyForAddress } from "../session-scopes.ts";

export type Placement =
  | { ok: true; orgId: string; memberId: string; kind: "personal" | "company" }
  | {
      ok: false;
      /** The address is a company's and the person is not its member, or is outside the scope. */
      reason: "not_a_member" | "outside_scope";
      orgId: string;
    };

/**
 * The workspace and member `address` goes to when `userId` connects it. A locked domain always
 * lands in the workspace that owns it; otherwise it stays in `orgId` (the workspace the user
 * connected it from), or falls back to their Personal space when no `orgId` was given.
 * With `scopeOrgId` (a session opened with a company's address), only that company may receive it.
 */
export const placeForAddress: (
  db: Db,
  input: { userId: string; address: string; orgId?: string; scopeOrgId?: string | null },
) => Promise<Placement> = async (db, input) => {
  const company = await companyForAddress(db, input.address);
  const orgId = company ?? input.orgId ?? (await ensurePersonalSpace(db, input.userId));
  if (input.scopeOrgId && orgId !== input.scopeOrgId) {
    return { ok: false, reason: "outside_scope", orgId };
  }
  const [member] = await db
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.organizationId, orgId), eq(members.userId, input.userId)));
  if (!member) return { ok: false, reason: "not_a_member", orgId };
  return {
    ok: true,
    orgId,
    memberId: member.id,
    kind: company || input.orgId ? "company" : "personal",
  };
};

/** A mailbox in someone's Personal space whose address a company they belong to has since locked. */
export interface MisplacedMailbox {
  id: string;
  orgId: string;
  address: string;
  provider: (typeof mailboxes.$inferSelect)["provider"];
  credentialsEnc: string;
  targetOrgId: string;
  targetMemberId: string;
}

/**
 * Personal-space mailboxes that belong to another workspace now: their domain, or a parent of it,
 * is locked by a workspace (a company or another Personal space) their owner (the mailbox's, not
 * the space's) is a member of. The closest lock wins; one held by the space itself keeps the
 * mailbox where it is. A mailbox whose owner is not a member there stays until they join.
 *
 * Connected accounts on unlocked domains (gmail.com, outlook.com, icloud.com, etc.) stay in
 * whichever workspace they were connected in or moved to.
 */
export async function listMisplacedMailboxes(db: Db) {
  const rows = (await db.execute(sql`
    with closest as (
      select distinct on (m.id) m.id as mailbox_id, d.org_id
      from ${mailboxes} m
      join ${personalSpaces} ps on ps.org_id = m.org_id
      join ${mailDomains} d
        on lower(split_part(m.address, '@', 2)) = d.domain
        or lower(split_part(m.address, '@', 2)) like '%.' || d.domain
      where m.kind = 'personal' and m.status <> 'disabled'
      order by m.id, length(d.domain) desc
    )
    select m.id, m.org_id, m.address, m.provider, m.credentials_enc,
      c.org_id as target_org_id, cm.id as target_member_id
    from closest c
    join ${mailboxes} m on m.id = c.mailbox_id
    join ${mailboxAccess} oa on oa.mailbox_id = m.id and oa.role = 'owner'
    join ${members} om on om.id = oa.member_id and om.organization_id = m.org_id
    join ${members} cm on cm.organization_id = c.org_id and cm.user_id = om.user_id
    where c.org_id <> m.org_id`)) as unknown as {
    id: string;
    org_id: string;
    address: string;
    provider: MisplacedMailbox["provider"];
    credentials_enc: string;
    target_org_id: string;
    target_member_id: string;
  }[];
  return rows.map((row) => ({
    id: row.id,
    orgId: row.org_id,
    address: row.address,
    provider: row.provider,
    credentialsEnc: row.credentials_enc,
    targetOrgId: row.target_org_id,
    targetMemberId: row.target_member_id,
  })) satisfies MisplacedMailbox[];
}

/**
 * Whether `mailboxId` holds work only Postgres has: a draft (drafts are not mirrored to the
 * provider) or an outbox action not finished yet. Moving it would delete them.
 */
export async function hasUnsyncedWork(db: Db, mailboxId: string) {
  const [row] = (await db.execute(sql`
    select (
      exists (select 1 from ${drafts} d where d.mailbox_id = ${mailboxId})
      or exists (
        select 1 from ${mailActions} a
        where a.mailbox_id = ${mailboxId} and a.status in ('pending', 'running')
      )
    ) as busy`)) as unknown as { busy: boolean }[];
  return row?.busy ?? false;
}

/**
 * Whether every folder of `mailboxId` has finished importing at least once, and it has at least
 * one. `synced_at` is not enough: a folder's first position (UIDNEXT 0) is saved before anything
 * is imported, and a failed import keeps it. Only a completed import stores the server's UIDNEXT,
 * which is at least 1 even for an empty folder.
 */
export async function firstSyncDone(db: Db, mailboxId: string) {
  const [row] = (await db.execute(sql`
    select exists (select 1 from ${mailboxFolders} f where f.mailbox_id = ${mailboxId})
      and not exists (
        select 1 from ${mailboxFolders} f
        where f.mailbox_id = ${mailboxId} and coalesce(f.uidnext, 0) = 0
      ) as done`)) as unknown as { done: boolean }[];
  return row?.done ?? false;
}

/**
 * Copies Wok-only thread state (read, deferred, done; kept nowhere else) from one
 * copy of a mailbox to another, for `toMemberId`. A thread matches by the provider's thread id
 * or by a message both copies hold. Merged into whatever the new copy's sync already wrote: read
 * if either says so, the later done mark, the new copy's deferral if it has one. Merging is
 * idempotent, so a run that repeats changes nothing. Answers how many threads it touched.
 */
export async function carryThreadState(
  db: Db,
  input: { fromMailboxId: string; toMailboxId: string; toOrgId: string; toMemberId: string },
) {
  const rows = (await db.execute(sql`
    insert into ${threadState} (org_id, thread_id, member_id, read, snoozed_until, done_through)
    select distinct on (nt.id)
      ${input.toOrgId}, nt.id, ${input.toMemberId}, s.read, s.snoozed_until, s.done_through
    from ${threadState} s
    join ${threads} ot on ot.id = s.thread_id and ot.mailbox_id = ${input.fromMailboxId}
    join ${threads} nt on nt.mailbox_id = ${input.toMailboxId} and (
      (ot.provider_thread_id is not null and nt.provider_thread_id = ot.provider_thread_id)
      or exists (
        select 1 from ${messages} om
        join ${messages} nm
          on nm.message_id_header = om.message_id_header and nm.mailbox_id = ${input.toMailboxId}
        where om.thread_id = ot.id and nm.thread_id = nt.id
      )
    )
    order by nt.id, s.updated_at desc
    on conflict (thread_id, member_id) do update set
      read = ${threadState}.read or excluded.read,
      done_through = greatest(${threadState}.done_through, excluded.done_through),
      snoozed_until = coalesce(${threadState}.snoozed_until, excluded.snoozed_until)
    returning thread_id`)) as unknown as { thread_id: string }[];
  return rows.length;
}
