import { and, asc, eq, gte, inArray, ne, sql } from "drizzle-orm";
import type { Executor } from "./conversation-core.ts";
import { mailboxes, messages } from "../schema/index.ts";

/** Mail dated earlier than this before it arrives is history (a first sync), not new mail. */
export const ARRIVAL_WINDOW_MS = 60 * 60 * 1000;

export interface MailArrivalPreview {
  threadId: string;
  messageId: string;
  fromName: string | null;
  fromAddress: string;
  subject: string;
}

/**
 * The newest arriving message per thread, by mailbox, for messages `messageIds` that arrived as
 * new mail. Lets watch sockets show desktop notifications without an extra thread fetch.
 */
export const newArrivalPreviews: (
  db: Executor,
  messageIds: readonly string[],
  now?: Date,
) => Promise<Map<string, MailArrivalPreview[]>> = async (db, messageIds, now = new Date()) => {
  const arrived = new Map<string, MailArrivalPreview[]>();
  if (messageIds.length === 0) return arrived;
  const rows = await db
    .select({
      mailboxId: messages.mailboxId,
      threadId: messages.threadId,
      messageId: messages.id,
      fromName: messages.fromName,
      fromAddress: messages.fromAddress,
      subject: messages.subject,
    })
    .from(messages)
    .innerJoin(mailboxes, eq(mailboxes.id, messages.mailboxId))
    .where(
      and(
        inArray(messages.id, [...new Set(messageIds)]),
        eq(messages.automated, false),
        gte(messages.sentAt, new Date(now.getTime() - ARRIVAL_WINDOW_MS)),
        ne(sql`lower(${messages.fromAddress})`, sql`lower(${mailboxes.address})`),
      ),
    )
    .orderBy(asc(messages.sentAt), asc(messages.id));
  const byMailboxThread = new Map<string, Map<string, MailArrivalPreview>>();
  for (const { mailboxId, ...preview } of rows) {
    const threads = byMailboxThread.get(mailboxId) ?? new Map<string, MailArrivalPreview>();
    threads.set(preview.threadId, preview);
    byMailboxThread.set(mailboxId, threads);
  }
  for (const [mailboxId, threads] of byMailboxThread) {
    arrived.set(mailboxId, [...threads.values()]);
  }
  return arrived;
};

/** The threads, by mailbox, that the messages `messageIds` arrived in as new mail. */
export const newArrivals: (
  db: Executor,
  messageIds: readonly string[],
  now?: Date,
) => Promise<Map<string, Set<string>>> = async (db, messageIds, now = new Date()) => {
  const previews = await newArrivalPreviews(db, messageIds, now);
  return new Map(
    [...previews.entries()].map(([mailboxId, items]) => [
      mailboxId,
      new Set(items.map((item) => item.threadId)),
    ]),
  );
};
