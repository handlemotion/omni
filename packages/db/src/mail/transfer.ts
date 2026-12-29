import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "../client.ts";
import {
  assignments,
  attachments,
  cannedReplies,
  conversationEvents,
  customers,
  drafts,
  invitationInboxes,
  listUnsubscribes,
  mailActions,
  mailboxAccess,
  mailboxes,
  mailboxFolders,
  members,
  messages,
  notes,
  notifications,
  pendingMailEvents,
  signatures,
  threadLabelDismissals,
  threadLabels,
  threads,
  threadState,
  threadTags,
  triageFeedback,
  uploads,
} from "../schema/index.ts";
import { companyForAddress } from "../session-scopes.ts";
import { ensureMailboxTeam } from "./mailbox-teams.ts";

const CONNECTED_PROVIDERS = new Set(["gmail", "microsoft", "icloud"]);

export type TransferMailboxesResult =
  | { ok: true; movedIds: string[] }
  | { ok: false; reason: "mailbox_conflict"; addresses: string[] };

export type TransferConnectedMailboxResult =
  | { ok: true; mailboxId: string }
  | { ok: false; reason: "not_found" | "not_movable" | "domain_locked" }
  | { ok: false; reason: "mailbox_conflict"; addresses: string[] };

const toArray = (ids: string[]) =>
  sql`array[${sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  )}]::text[]`;

async function cleanupOrgScopedRows(
  tx: Db,
  movedIds: string[],
  fromOrgId: string,
  toOrgId: string,
) {
  const ids = toArray(movedIds);
  const movedThreads = sql`(select id from ${threads} where mailbox_id = any(${ids}))`;
  const mappedFrom = sql`(
    select fm.id from ${members} fm
    join ${members} tm on tm.user_id = fm.user_id and tm.organization_id = ${toOrgId}
    where fm.organization_id = ${fromOrgId}
  )`;

  await tx.delete(invitationInboxes).where(inArray(invitationInboxes.mailboxId, movedIds));
  await tx.execute(sql`delete from ${notifications} where thread_id in ${movedThreads}`);
  await tx.execute(sql`delete from ${threadLabels} where thread_id in ${movedThreads}`);
  await tx.execute(sql`delete from ${threadLabelDismissals} where thread_id in ${movedThreads}`);

  await tx.execute(
    sql`delete from ${signatures}
      where mailbox_id = any(${ids}) and member_id is not null and member_id not in ${mappedFrom}`,
  );
  await tx.execute(
    sql`delete from ${threadState}
      where thread_id in ${movedThreads} and member_id not in ${mappedFrom}`,
  );
  await tx.execute(
    sql`delete from ${assignments}
      where thread_id in ${movedThreads} and member_id not in ${mappedFrom}`,
  );
  await tx.execute(
    sql`delete from ${triageFeedback}
      where thread_id in ${movedThreads} and member_id not in ${mappedFrom}`,
  );
}

async function remapCustomers(tx: Db, movedIds: string[], toOrgId: string, now: Date) {
  const ids = toArray(movedIds);
  const at = sql`${now.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into ${customers} (
      id, org_id, address, name, name_seen_at, domain, company,
      first_seen_at, last_seen_at, created_at, updated_at
    )
    select distinct on (c.address)
      gen_random_uuid()::text, ${toOrgId}, c.address, c.name, c.name_seen_at, c.domain, c.company,
      c.first_seen_at, c.last_seen_at, c.created_at, ${at}
    from ${threads} t
    join ${customers} c on c.id = t.customer_id
    where t.mailbox_id = any(${ids})
    on conflict (org_id, address) do nothing
  `);
  await tx.execute(sql`
    update ${threads} t
    set customer_id = tc.id
    from ${customers} fc
    join ${customers} tc on tc.org_id = ${toOrgId} and tc.address = fc.address
    where t.mailbox_id = any(${ids}) and t.customer_id = fc.id
  `);
}

async function remapMemberReferences(
  tx: Db,
  movedIds: string[],
  fromOrgId: string,
  toOrgId: string,
) {
  const ids = toArray(movedIds);
  const movedThreads = sql`(select id from ${threads} where mailbox_id = any(${ids}))`;
  const remap = (col: string) => sql`(
    select tm.id from ${members} fm
    join ${members} tm on tm.user_id = fm.user_id and tm.organization_id = ${toOrgId}
    where fm.organization_id = ${fromOrgId} and fm.id = ${sql.raw(col)}
  )`;

  await tx.execute(sql`
    update ${threadState} s set org_id = ${toOrgId}, member_id = ${remap("s.member_id")}
    where s.thread_id in ${movedThreads}
  `);
  await tx.execute(sql`
    update ${assignments} a set org_id = ${toOrgId}, member_id = ${remap("a.member_id")}
    where a.thread_id in ${movedThreads}
  `);
  await tx.execute(sql`
    update ${triageFeedback} f set org_id = ${toOrgId}, member_id = ${remap("f.member_id")}
    where f.thread_id in ${movedThreads}
  `);
  await tx.execute(sql`
    update ${signatures} s set member_id = ${remap("s.member_id")}
    where s.mailbox_id = any(${ids}) and s.member_id is not null
  `);
  await tx.execute(sql`
    update ${threads} t set assignee_member_id = ${remap("t.assignee_member_id")}
    where t.mailbox_id = any(${ids}) and t.assignee_member_id is not null
  `);
  await tx.execute(sql`
    update ${messages} m set sent_by_member_id = ${remap("m.sent_by_member_id")}
    where m.mailbox_id = any(${ids}) and m.sent_by_member_id is not null
  `);
  await tx.execute(sql`
    update ${conversationEvents} e set actor_member_id = ${remap("e.actor_member_id")}
    where e.mailbox_id = any(${ids}) and e.actor_member_id is not null
  `);
  await tx.execute(sql`
    update ${notes} n
    set
      author_member_id = case when n.author_member_id is null then null else ${remap("n.author_member_id")} end,
      mentions = coalesce((
        select array_agg(tm.id)
        from unnest(n.mentions) as u(mid)
        join ${members} fm on fm.id = u.mid and fm.organization_id = ${fromOrgId}
        join ${members} tm on tm.user_id = fm.user_id and tm.organization_id = ${toOrgId}
      ), '{}'::text[])
    where n.mailbox_id = any(${ids})
  `);
  await tx.execute(sql`
    update ${threadTags} tt
    set
      org_id = ${toOrgId},
      added_by_member_id = case when tt.added_by_member_id is null then null else ${remap("tt.added_by_member_id")} end
    where tt.thread_id in ${movedThreads}
  `);
  await tx.execute(sql`
    update ${cannedReplies} cr set created_by_member_id = ${remap("cr.created_by_member_id")}
    where cr.mailbox_id = any(${ids}) and cr.created_by_member_id is not null
  `);
  await tx.execute(sql`
    update ${mailActions} ma set member_id = ${remap("ma.member_id")}
    where ma.mailbox_id = any(${ids}) and ma.member_id is not null
  `);
  await tx.execute(sql`
    update ${uploads} u set member_id = ${remap("u.member_id")}
    where u.mailbox_id = any(${ids}) and u.member_id is not null
  `);
  await tx.execute(sql`
    update ${drafts} d
    set
      author_member_id = case when d.author_member_id is null then null else ${remap("d.author_member_id")} end,
      updated_by_member_id = case when d.updated_by_member_id is null then null else ${remap("d.updated_by_member_id")} end
    where d.mailbox_id = any(${ids})
  `);
  await tx.execute(sql`
    update ${listUnsubscribes} lu set member_id = ${remap("lu.member_id")}
    where lu.mailbox_id = any(${ids}) and lu.member_id is not null
  `);
}

async function moveMailboxes(
  tx: Db,
  moving: { id: string; address: string; kind: (typeof mailboxes.$inferSelect)["kind"] }[],
  input: {
    fromOrgId: string;
    toOrgId: string;
    toActorMemberId?: string | null;
    now: Date;
  },
) {
  if (moving.length === 0) return { ok: true, movedIds: [] } satisfies TransferMailboxesResult;

  const movedIds = moving.map((m) => m.id);
  const addresses = moving.map((m) => m.address.toLowerCase());
  const conflicts = await tx
    .select({ address: mailboxes.address })
    .from(mailboxes)
    .where(
      and(eq(mailboxes.orgId, input.toOrgId), inArray(sql`lower(${mailboxes.address})`, addresses)),
    );
  if (conflicts.length > 0) {
    return {
      ok: false,
      reason: "mailbox_conflict",
      addresses: conflicts.map((c) => c.address),
    } satisfies TransferMailboxesResult;
  }

  const ids = toArray(movedIds);
  const remappedGrants = (await tx.execute(sql`
    select a.mailbox_id, tm.id as to_member_id, a.role
    from ${mailboxAccess} a
    join ${members} fm on fm.id = a.member_id and fm.organization_id = ${input.fromOrgId}
    join ${members} tm on tm.user_id = fm.user_id and tm.organization_id = ${input.toOrgId}
    where a.mailbox_id = any(${ids})
  `)) as unknown as {
    mailbox_id: string;
    to_member_id: string;
    role: (typeof mailboxAccess.$inferSelect)["role"];
  }[];

  await tx.delete(mailboxAccess).where(inArray(mailboxAccess.mailboxId, movedIds));
  await cleanupOrgScopedRows(tx, movedIds, input.fromOrgId, input.toOrgId);
  await remapCustomers(tx, movedIds, input.toOrgId, input.now);

  const at = sql`${input.now.toISOString()}::timestamptz`;
  await tx.execute(sql`
    update ${mailboxes} mb
    set
      org_id = ${input.toOrgId},
      team_id = null,
      auto_assign_last_member_id = (
        select tm.id from ${members} fm
        join ${members} tm on tm.user_id = fm.user_id and tm.organization_id = ${input.toOrgId}
        where fm.organization_id = ${input.fromOrgId} and fm.id = mb.auto_assign_last_member_id
      ),
      updated_at = ${at}
    where mb.id = any(${ids})
  `);

  await tx.execute(sql`
    update ${mailboxFolders} set org_id = ${input.toOrgId} where mailbox_id = any(${ids})
  `);
  await tx.execute(sql`
    update ${attachments}
    set org_id = ${input.toOrgId}
    where message_id in (select id from ${messages} where mailbox_id = any(${ids}))
  `);
  await tx.execute(sql`
    update ${pendingMailEvents}
    set event = jsonb_set(event, '{orgId}', to_jsonb(${input.toOrgId}::text))
    where mailbox_id = any(${ids}) and event ? 'orgId'
  `);

  await remapMemberReferences(tx, movedIds, input.fromOrgId, input.toOrgId);

  const grantsToInsert = remappedGrants.map((g) => ({
    orgId: input.toOrgId,
    mailboxId: g.mailbox_id,
    memberId: g.to_member_id,
    role: g.role,
  }));
  const withGrant = new Set(grantsToInsert.map((g) => g.mailboxId));
  if (input.toActorMemberId) {
    for (const m of moving) {
      if (!withGrant.has(m.id)) {
        grantsToInsert.push({
          orgId: input.toOrgId,
          mailboxId: m.id,
          memberId: input.toActorMemberId,
          role: "owner",
        });
      }
    }
  }
  if (grantsToInsert.length > 0) {
    await tx.insert(mailboxAccess).values(grantsToInsert).onConflictDoNothing();
  }
  for (const m of moving) {
    if (m.kind === "shared") await ensureMailboxTeam(tx, m.id);
  }

  return { ok: true, movedIds } satisfies TransferMailboxesResult;
}

/**
 * Moves every mailbox on `domain` from `fromOrgId` to `toOrgId`, keeping all mail, drafts, tags,
 * notes, SLA rules, signatures and per-member state for people who belong to both workspaces.
 * Must run inside the same transaction as moving `mail_domains`.
 */
export async function transferDomainMailboxes(
  tx: Db,
  input: {
    fromOrgId: string;
    toOrgId: string;
    domain: string;
    toActorMemberId?: string | null;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  const moving = await tx
    .select({
      id: mailboxes.id,
      address: mailboxes.address,
      kind: mailboxes.kind,
    })
    .from(mailboxes)
    .where(
      and(
        eq(mailboxes.orgId, input.fromOrgId),
        sql`lower(split_part(${mailboxes.address}, '@', 2)) = ${input.domain}`,
      ),
    )
    .for("update");
  return moveMailboxes(tx, moving, {
    fromOrgId: input.fromOrgId,
    toOrgId: input.toOrgId,
    toActorMemberId: input.toActorMemberId,
    now,
  });
}

/**
 * Moves one personal connected account (Google, Outlook, iCloud) from `fromOrgId` to `toOrgId`,
 * keeping all mail, drafts, signatures, unsubscribes and read/done state. Refused when the
 * address's domain is locked to another workspace (move the domain instead) or the destination
 * already holds that address.
 */
export async function transferConnectedMailbox(
  db: Db,
  input: {
    mailboxId: string;
    fromOrgId: string;
    fromMemberId: string;
    toOrgId: string;
    toMemberId: string;
    now?: Date;
  },
) {
  const now = input.now ?? new Date();
  return db.transaction<TransferConnectedMailboxResult>(async (tx) => {
    const [mailbox] = await tx
      .select({
        id: mailboxes.id,
        address: mailboxes.address,
        kind: mailboxes.kind,
        provider: mailboxes.provider,
      })
      .from(mailboxes)
      .where(and(eq(mailboxes.id, input.mailboxId), eq(mailboxes.orgId, input.fromOrgId)))
      .for("update");
    if (!mailbox) return { ok: false, reason: "not_found" } as const;
    if (mailbox.kind !== "personal" || !CONNECTED_PROVIDERS.has(mailbox.provider)) {
      return { ok: false, reason: "not_movable" } as const;
    }
    const [grant] = await tx
      .select({ memberId: mailboxAccess.memberId })
      .from(mailboxAccess)
      .where(
        and(
          eq(mailboxAccess.mailboxId, mailbox.id),
          eq(mailboxAccess.memberId, input.fromMemberId),
          eq(mailboxAccess.role, "owner"),
        ),
      );
    if (!grant) return { ok: false, reason: "not_found" } as const;
    const lockedBy = await companyForAddress(tx as unknown as Db, mailbox.address);
    if (lockedBy && lockedBy !== input.toOrgId) {
      return { ok: false, reason: "domain_locked" } as const;
    }
    const moved = await moveMailboxes(tx as unknown as Db, [mailbox], {
      fromOrgId: input.fromOrgId,
      toOrgId: input.toOrgId,
      toActorMemberId: input.toMemberId,
      now,
    });
    if (!moved.ok) return moved;
    return { ok: true, mailboxId: mailbox.id } as const;
  });
}
