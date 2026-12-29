import { asc, desc, eq, or, sql } from "drizzle-orm";
import type { Db } from "./client.ts";
import { isCompany } from "./personal-space.ts";
import { members, sessions } from "./schema/auth.ts";
import { sessionScopes } from "./schema/identity.ts";
import { mailDomains } from "./schema/domains.ts";

/**
 * The workspace whose locked domain `address` is on, or null: a company's or a Personal space's,
 * alike. A lock on a parent counts
 * (`acme.com` covers `ana@mail.acme.com`), the closest lock winning; free-mail domains are never
 * locked, since nobody can publish a challenge on them.
 */
export async function companyForAddress(db: Db, address: string) {
  const at = address.lastIndexOf("@");
  if (at < 0) return null;
  const domain = address
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.$/, "");
  if (!domain) return null;
  const [lock] = await db
    .select({ orgId: mailDomains.orgId })
    .from(mailDomains)
    .where(or(eq(mailDomains.domain, domain), sql`${domain} like '%.' || ${mailDomains.domain}`))
    .orderBy(desc(sql`length(${mailDomains.domain})`))
    .limit(1);
  return lock?.orgId ?? null;
}

/** Records that `sessionId` reaches only `orgId`. Idempotent: the first scope stands. */
export async function scopeSession(db: Db, sessionId: string, orgId: string) {
  await db
    .insert(sessionScopes)
    .values({ sessionId, orgId })
    .onConflictDoNothing({ target: sessionScopes.sessionId });
}

/**
 * What `sessionId` may reach: `{ scopeOrgId }`, null when it is unscoped. Answers null for the
 * whole result when the session no longer exists: Better Auth's signed cookie cache keeps a
 * deleted session readable for a while, and with its scope row gone it would read as unscoped.
 */
export const sessionAccess: (
  db: Db,
  sessionId: string,
) => Promise<{ scopeOrgId: string | null } | null> = async (db, sessionId) => {
  const [row] = await db
    .select({ id: sessions.id, scopeOrgId: sessionScopes.orgId })
    .from(sessions)
    .leftJoin(sessionScopes, eq(sessionScopes.sessionId, sessions.id))
    .where(eq(sessions.id, sessionId));
  return row ? { scopeOrgId: row.scopeOrgId } : null;
};

export interface SessionMember {
  id: string;
  orgId: string;
  userId: string;
  role: string;
}

/**
 * Resolves a session's scope and active member in one query, avoiding the sequential
 * `sessionAccess` then `findMember` round trips. Returns null when the session no longer exists.
 */
export const resolveSessionMember: (
  db: Db,
  input: { sessionId: string; userId: string; activeOrg?: string | null },
) => Promise<{ scopeOrgId: string | null; member: SessionMember | null } | null> = async (
  db,
  { sessionId, userId, activeOrg },
) => {
  const orgParam = activeOrg ?? null;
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
      member: activeMember,
    })
    .from(sessions)
    .leftJoin(sessionScopes, eq(sessionScopes.sessionId, sessions.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ? { scopeOrgId: row.scopeOrgId, member: row.member } : null;
};
