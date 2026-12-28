import { eq } from "drizzle-orm";
import { mailboxAccess, members, threads } from "../schema/index.ts";
import { type GrantScope, grantInOrg } from "./grants.ts";

export function conversationReadQueries(scope: GrantScope) {
  const { db, threadGrant, threadOrg } = scope;
  return {
    async threadAudience(threadId: string) {
      const [thread] = await db
        .select({ mailboxId: threads.mailboxId, orgId: threads.orgId })
        .from(threads)
        .innerJoin(...threadGrant)
        .innerJoin(...threadOrg)
        .where(eq(threads.id, threadId))
        .limit(1);
      if (!thread) return null;
      const rows = await db
        .select({ memberId: mailboxAccess.memberId })
        .from(mailboxAccess)
        .innerJoin(members, grantInOrg(thread.orgId))
        .where(eq(mailboxAccess.mailboxId, thread.mailboxId));
      return { mailboxId: thread.mailboxId, memberIds: rows.map((r) => r.memberId) };
    },
  };
}
