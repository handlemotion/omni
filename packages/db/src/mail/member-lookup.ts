import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "../client.ts";
import { isCompany } from "../personal-space.ts";
import type { SessionMember } from "../session-scopes.ts";
import {
  drafts,
  mailActions,
  mailboxAccess,
  mailboxes,
  members,
  sessions,
  sessionScopes,
  threads,
} from "../schema/index.ts";
import type { GrantScope } from "./grants.ts";

const memberColumns = {
  id: members.id,
  orgId: members.organizationId,
  userId: members.userId,
  role: members.role,
};

/** The grantees' mailboxes, and which of their members reaches a mailbox, thread or action. */
export function memberLookupQueries({
  db,
  access,
  threadGrant,
  threadOrg,
  mailboxGrant,
  mailboxOrg,
}: GrantScope) {
  async function memberForMailbox(mailboxId: string) {
    const [row] = await db
      .select(memberColumns)
      .from(mailboxes)
      .innerJoin(...mailboxGrant)
      .innerJoin(...mailboxOrg)
      .where(eq(mailboxes.id, mailboxId))
      .limit(1);
    return row ?? null;
  }

  return {
    memberForMailbox,

    async memberForResource(kind: "draft" | "action", id: string) {
      const table = kind === "draft" ? drafts : mailActions;
      const [row] = await db
        .select({ mailboxId: table.mailboxId })
        .from(table)
        .where(eq(table.id, id));
      return row ? memberForMailbox(row.mailboxId) : null;
    },

    async memberFor(threadId: string) {
      const [row] = await db
        .select(memberColumns)
        .from(threads)
        .innerJoin(...threadGrant)
        .innerJoin(...threadOrg)
        .where(eq(threads.id, threadId))
        .limit(1);
      return row ?? null;
    },

    async listMailboxes() {
      return db
        .select({
          id: mailboxes.id,
          orgId: mailboxes.orgId,
          address: mailboxes.address,
          kind: mailboxes.kind,
          provider: mailboxes.provider,
          status: mailboxes.status,
          role: mailboxAccess.role,
          label: mailboxes.label,
          picture: mailboxes.picture,
        })
        .from(mailboxes)
        .innerJoin(...mailboxGrant)
        .innerJoin(...mailboxOrg)
        .orderBy(mailboxes.address);
    },

    async googleAccounts() {
      return db
        .select({
          id: mailboxes.id,
          orgId: mailboxes.orgId,
          address: mailboxes.address,
          status: mailboxes.status,
          memberId: mailboxAccess.memberId,
        })
        .from(mailboxes)
        .innerJoin(...mailboxGrant)
        .innerJoin(...mailboxOrg)
        .where(and(eq(mailboxes.provider, "gmail"), eq(mailboxes.kind, "personal")))
        .orderBy(mailboxes.address);
    },

    async microsoftAccounts() {
      return db
        .select({
          id: mailboxes.id,
          orgId: mailboxes.orgId,
          address: mailboxes.address,
          status: mailboxes.status,
          memberId: mailboxAccess.memberId,
        })
        .from(mailboxes)
        .innerJoin(...mailboxGrant)
        .innerJoin(...mailboxOrg)
        .where(and(eq(mailboxes.provider, "microsoft"), eq(mailboxes.kind, "personal")))
        .orderBy(mailboxes.address);
    },

    async icloudAccounts() {
      return db
        .select({
          id: mailboxes.id,
          orgId: mailboxes.orgId,
          address: mailboxes.address,
          status: mailboxes.status,
          memberId: mailboxAccess.memberId,
        })
        .from(mailboxes)
        .innerJoin(...mailboxGrant)
        .innerJoin(...mailboxOrg)
        .where(and(eq(mailboxes.provider, "icloud"), eq(mailboxes.kind, "personal")))
        .orderBy(mailboxes.address);
    },

    async getAction(actionId: string) {
      const [actionGrant, actionOrg] = access(mailActions.mailboxId, mailActions.orgId);
      const [row] = await db
        .select({
          id: mailActions.id,
          mailboxId: mailActions.mailboxId,
          kind: mailActions.kind,
          status: mailActions.status,
          attempts: mailActions.attempts,
          error: mailActions.lastError,
          createdAt: mailActions.createdAt,
          completedAt: mailActions.completedAt,
        })
        .from(mailActions)
        .innerJoin(...actionGrant)
        .innerJoin(...actionOrg)
        .where(and(eq(mailActions.id, actionId), eq(mailActions.memberId, mailboxAccess.memberId)));
      return row ?? null;
    },
  };
}

/**
 * Resolves a session's scope and acting member for a thread route in one SQL query: prefers the
 * member of `userId` (within `scopeOrgId`, when set) who can see `threadId`, falling back to the
 * active workspace's member when none can see the thread. Returns null when the session is gone.
 */
export const resolveThreadSessionMember: (
  db: Db,
  input: { sessionId: string; userId: string; activeOrg?: string | null; threadId: string },
) => Promise<{ scopeOrgId: string | null; member: SessionMember | null } | null> = async (
  db,
  input,
) => {
  const { sessionId, userId, threadId } = input;
  const orgParam = input.activeOrg ?? null;
  const threadMember = sql<SessionMember | null>`(
    select jsonb_build_object(
      'id', ${members.id},
      'orgId', ${members.organizationId},
      'userId', ${members.userId},
      'role', ${members.role}
    )
    from ${threads}
    inner join ${mailboxAccess} on ${mailboxAccess.mailboxId} = ${threads.mailboxId}
    inner join ${members} on ${members.id} = ${mailboxAccess.memberId}
      and ${members.organizationId} = ${threads.orgId}
      and ${members.userId} = ${userId}
      and (${sessionScopes.orgId} is null or ${members.organizationId} = ${sessionScopes.orgId})
    where ${threads.id} = ${threadId}
    limit 1
  )`;
  const activeMember = sql<SessionMember | null>`(
    select jsonb_build_object(
      'id', ${members.id},
      'orgId', ${members.organizationId},
      'userId', ${members.userId},
      'role', ${members.role}
    )
    from ${members}
    where ${members.userId} = ${userId}
      and (
        (${sessionScopes.orgId} is not null
          and (${orgParam}::text is null or ${orgParam}::text = ${sessionScopes.orgId})
          and ${members.organizationId} = ${sessionScopes.orgId})
        or
        (${sessionScopes.orgId} is null
          and (${orgParam}::text is null or ${members.organizationId} = ${orgParam}::text))
      )
    order by case when ${isCompany(db, members.organizationId)} then 0 else 1 end, ${asc(members.createdAt)}
    limit 1
  )`;
  const [row] = await db
    .select({
      scopeOrgId: sessionScopes.orgId,
      member: sql<SessionMember | null>`coalesce(${threadMember}, ${activeMember})`,
    })
    .from(sessions)
    .leftJoin(sessionScopes, eq(sessionScopes.sessionId, sessions.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ? { scopeOrgId: row.scopeOrgId, member: row.member } : null;
};
