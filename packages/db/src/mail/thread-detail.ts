import { and, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import {
  attachments,
  listUnsubscribes,
  mailboxAccess,
  mailboxes,
  messages,
  threadState,
  threads,
} from "../schema/index.ts";
import type { GrantScope } from "./grants.ts";

const { searchVector: _searchVector, ...messageColumns } = getTableColumns(messages);

export interface ThreadStatePatch {
  read: boolean;
}

export function threadDetailQueries({
  db,
  threadGrant,
  threadOrg,
  messageGrant,
  messageOrg,
  myState,
  threadFields,
}: GrantScope) {
  async function getThreads(threadIds: readonly string[]) {
    if (threadIds.length === 0) return [];
    const ids = [...new Set(threadIds)];
    const [threadRows, rows, files] = await Promise.all([
      db
        .select({
          ...threadFields,
          mailboxAddress: mailboxes.address,
          mailboxKind: mailboxes.kind,
        })
        .from(threads)
        .innerJoin(...threadGrant)
        .innerJoin(...threadOrg)
        .innerJoin(mailboxes, eq(mailboxes.id, threads.mailboxId))
        .leftJoin(threadState, myState)
        .where(inArray(threads.id, ids)),
      db
        .select({
          ...messageColumns,
          unsubscribed: sql<boolean>`coalesce(${messages.sentAt} <= ${listUnsubscribes.unsubscribedAt}, false)`,
        })
        .from(messages)
        .innerJoin(...messageGrant)
        .innerJoin(...messageOrg)
        .leftJoin(
          listUnsubscribes,
          and(
            eq(listUnsubscribes.mailboxId, messages.mailboxId),
            eq(listUnsubscribes.sender, sql`lower(${messages.fromAddress})`),
          ),
        )
        .where(inArray(messages.threadId, ids))
        .orderBy(messages.sentAt, messages.id),
      db
        .select(getTableColumns(attachments))
        .from(attachments)
        .innerJoin(messages, eq(messages.id, attachments.messageId))
        .innerJoin(...messageGrant)
        .innerJoin(...messageOrg)
        .where(inArray(messages.threadId, ids)),
    ]);
    const byId = new Map(threadRows.map((thread) => [thread.id, thread]));
    return ids.flatMap((id) => {
      const thread = byId.get(id);
      if (!thread) return [];
      return [
        {
          ...thread,
          messages: rows
            .filter((m) => m.threadId === id)
            .map((m) => ({
              ...m,
              attachments: files.filter((a) => a.messageId === m.id),
            })),
        },
      ];
    });
  }

  return {
    getThreads,

    async getThread(threadId: string) {
      const [thread] = await getThreads([threadId]);
      return thread ?? null;
    },

    async setThreadState(threadId: string, patch: ThreadStatePatch) {
      const [row] = await db
        .insert(threadState)
        .select(
          db
            .select({
              orgId: threads.orgId,
              threadId: threads.id,
              memberId: mailboxAccess.memberId,
              read: sql`${patch.read}::boolean`.as("read"),
              snoozedUntil: sql`null::timestamptz`.as("snoozed_until"),
              doneThrough: sql`null::timestamptz`.as("done_through"),
              updatedAt: sql`now()`.as("updated_at"),
            })
            .from(threads)
            .innerJoin(...threadGrant)
            .innerJoin(...threadOrg)
            .where(eq(threads.id, threadId)),
        )
        .onConflictDoUpdate({
          target: [threadState.threadId, threadState.memberId],
          set: { read: sql`excluded.read`, updatedAt: sql`now()` },
        })
        .returning({
          orgId: threadState.orgId,
          mailboxId: sql<string>`(select ${threads.mailboxId} from ${threads} where ${threads.id} = ${threadState.threadId})`,
          read: threadState.read,
        });
      return row ?? null;
    },
  };
}
