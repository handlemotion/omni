import { AI_LABELS, type ThreadLane } from "@omni/contracts";
import {
  and,
  asc,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
  sql,
  type Column,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "../client.ts";
import type { Ex } from "../pg.ts";
import {
  aiUsage,
  labels,
  listUnsubscribes,
  mailboxAccess,
  mailboxes,
  mailboxFolders,
  messageLocations,
  messages,
  threadLabelDismissals,
  threadLabels,
  threads,
} from "../schema/index.ts";
import { groupFolderTargets } from "./member-mail.ts";

const isDistinctFrom = (column: Column, value: string) => sql`${column} is distinct from ${value}`;

function addressesFor(db: Db, thread: { orgId: string; mailboxId: string; kind: string }) {
  const inOrg = eq(mailboxes.orgId, thread.orgId);
  if (thread.kind === "shared") {
    return db.select({ address: mailboxes.address }).from(mailboxes).where(inOrg);
  }
  const theirs = alias(mailboxAccess, "theirs");
  return db
    .select({ address: mailboxes.address })
    .from(mailboxes)
    .where(
      and(
        inOrg,
        or(
          eq(mailboxes.id, thread.mailboxId),
          and(
            eq(mailboxes.kind, "personal"),
            exists(
              db
                .select({ one: sql`1` })
                .from(mailboxAccess)
                .innerJoin(theirs, eq(theirs.memberId, mailboxAccess.memberId))
                .where(
                  and(
                    eq(mailboxAccess.mailboxId, mailboxes.id),
                    eq(theirs.mailboxId, thread.mailboxId),
                  ),
                ),
            ),
          ),
        ),
      ),
    );
}

/**
 * A thread with its messages oldest first. `fromUs` is whether the reader's side wrote one: from
 * one of their addresses, or, whatever address it carries (an alias), sent through Wok or filed in
 * the mailbox's Sent folder.
 */
export async function loadThreadForAi(db: Db, threadId: string) {
  const [thread] = await db
    .select({
      id: threads.id,
      orgId: threads.orgId,
      mailboxId: threads.mailboxId,
      kind: mailboxes.kind,
      triage: threads.triage,
      triageSource: threads.triageSource,
      triageMessageId: threads.triageMessageId,
      triageCheckedAt: threads.triageCheckedAt,
      summaryMessageId: threads.summaryMessageId,
    })
    .from(threads)
    .innerJoin(mailboxes, eq(mailboxes.id, threads.mailboxId))
    .where(eq(threads.id, threadId));
  if (!thread) return null;

  const [rows, own] = await Promise.all([
    db
      .select({
        id: messages.id,
        subject: messages.subject,
        fromName: messages.fromName,
        fromAddress: messages.fromAddress,
        cleanText: messages.cleanText,
        sentAt: messages.sentAt,
        automated: messages.automated,
        listUnsubscribe: messages.listUnsubscribe,
        unsubscribed: sql<boolean>`${listUnsubscribes.id} is not null`,
        sent: sql<boolean>`(${messages.sentByMemberId} is not null or ${exists(
          db
            .select({ one: sql`1` })
            .from(messageLocations)
            .innerJoin(mailboxFolders, eq(mailboxFolders.id, messageLocations.folderId))
            .where(
              and(eq(messageLocations.messageId, messages.id), eq(mailboxFolders.role, "sent")),
            ),
        )})`,
      })
      .from(messages)
      .leftJoin(
        listUnsubscribes,
        and(
          eq(listUnsubscribes.mailboxId, messages.mailboxId),
          eq(listUnsubscribes.sender, sql`lower(${messages.fromAddress})`),
        ),
      )
      .where(eq(messages.threadId, threadId))
      .orderBy(asc(messages.sentAt), asc(messages.id)),
    addressesFor(db, thread),
  ]);
  const self = new Set(own.map((m) => m.address.toLowerCase()));
  return {
    ...thread,
    messages: rows.map(({ sent, ...row }) => ({
      ...row,
      fromUs: sent || self.has(row.fromAddress.toLowerCase()),
    })),
  };
}

/**
 * The labels the AI may put on a thread: every label of each member who can see its mailbox, but
 * those already on it and those their owner took off it. Oldest first.
 */
export async function labelsForAi(db: Db, thread: { id: string; mailboxId: string }) {
  const parent = alias(labels, "parent");
  const onThread = (marks: typeof threadLabels | typeof threadLabelDismissals) =>
    db
      .select({ one: sql`1` })
      .from(marks)
      .where(and(eq(marks.labelId, labels.id), eq(marks.threadId, thread.id)));
  return db
    .select({
      id: labels.id,
      memberId: labels.memberId,
      name: labels.name,
      parent: parent.name,
    })
    .from(labels)
    .innerJoin(
      mailboxAccess,
      and(
        eq(mailboxAccess.memberId, labels.memberId),
        eq(mailboxAccess.mailboxId, thread.mailboxId),
        eq(mailboxAccess.orgId, labels.orgId),
      ),
    )
    .leftJoin(parent, eq(parent.id, labels.parentId))
    .where(and(notExists(onThread(threadLabels)), notExists(onThread(threadLabelDismissals))))
    .orderBy(asc(labels.createdAt), asc(labels.id));
}

/**
 * Puts the AI's labels on a thread. Reads them again as it writes, so a label deleted, or taken
 * off, while the model ran is left out. Safe to run twice.
 */
export async function addAiLabels(db: Ex, threadId: string, labelIds: readonly string[]) {
  if (labelIds.length === 0) return;
  await db
    .insert(threadLabels)
    .select(
      db
        .select({
          orgId: labels.orgId,
          threadId: sql<string>`${threadId}::text`.as("thread_id"),
          labelId: labels.id,
          memberId: labels.memberId,
          createdAt: sql<Date>`now()`.as("created_at"),
        })
        .from(labels)
        .where(
          and(
            inArray(labels.id, [...labelIds]),
            notExists(
              db
                .select({ one: sql`1` })
                .from(threadLabelDismissals)
                .where(
                  and(
                    eq(threadLabelDismissals.labelId, labels.id),
                    eq(threadLabelDismissals.threadId, threadId),
                  ),
                ),
            ),
          ),
        ),
    )
    .onConflictDoNothing();
}

/**
 * Threads the AI filed under Needs reply or Awaiting reply and last judged before `before` (or
 * before that was recorded), longest unchecked first. A person's own filing is never re-checked.
 */
export async function listThreadsToRecheck(db: Db, input: { before: Date; limit: number }) {
  return db
    .select({ threadId: threads.id, mailboxId: threads.mailboxId, orgId: threads.orgId })
    .from(threads)
    .where(
      and(
        eq(threads.triageSource, "ai"),
        inArray(
          threads.triage,
          AI_LABELS.map((label) => label.id),
        ),
        or(isNull(threads.triageCheckedAt), lt(threads.triageCheckedAt, input.before)),
      ),
    )
    .orderBy(sql`${threads.triageCheckedAt} asc nulls first`, asc(threads.id))
    .limit(input.limit);
}

/**
 * Files the thread on the triage of `messageId`. A null bucket means triaged into no lane: the
 * thread's `triage` is cleared, but `messageId` is still marked as triaged. Writes nothing (returns false) when that message
 * is no longer the thread's latest, so a slow job can't overwrite the triage of a newer message,
 * or when a person re-sorted the thread on this same message: a re-sort holds until new mail.
 */
export async function saveTriage(
  db: Ex,
  threadId: string,
  result: {
    bucket: ThreadLane | null;
    confidence: number;
    messageId: string;
  },
) {
  const triaged = alias(messages, "triaged");
  const rows = await db
    .update(threads)
    .set({
      triage: result.bucket,
      triageConfidence: result.confidence,
      triageSource: "ai",
      triageMessageId: result.messageId,
      triagePausedUntil: null,
      triageCheckedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(threads.id, threadId),
        or(
          isNull(threads.triageSource),
          eq(threads.triageSource, "ai"),
          isDistinctFrom(threads.triageMessageId, result.messageId),
        ),
        notExists(
          db
            .select({ id: messages.id })
            .from(messages)
            .innerJoin(triaged, eq(triaged.id, result.messageId))
            .where(
              and(
                eq(messages.threadId, threadId),
                sql`(${messages.sentAt}, ${messages.id}) > (${triaged.sentAt}, ${triaged.id})`,
              ),
            ),
        ),
      ),
    )
    .returning({ id: threads.id });
  return rows.length > 0;
}

/**
 * Stores the summary (null when there is nothing to say, e.g. noise) and marks `messageId` as
 * covered, which is what makes a redelivered job a no-op. Writes nothing (returns false) when the
 * thread no longer holds `messageCount` messages: mail was merged in or pruned while the model
 * ran, so the summary covers a conversation that no longer exists, and the job queued for that
 * change writes the right one.
 */
export async function saveSummary(
  db: Db,
  threadId: string,
  input: { summary: string | null; messageId: string; messageCount: number },
) {
  const rows = await db
    .update(threads)
    .set({ summary: input.summary, summaryMessageId: input.messageId, updatedAt: new Date() })
    .where(
      and(
        eq(threads.id, threadId),
        sql`(select count(*) from ${messages} where ${messages.threadId} = ${threadId}) = ${input.messageCount}`,
      ),
    )
    .returning({ id: threads.id });
  return rows.length > 0;
}

export async function addAiUsage(
  db: Ex,
  orgId: string,
  day: string,
  usage: { tokensIn: number; tokensOut: number },
) {
  if (usage.tokensIn === 0 && usage.tokensOut === 0) return;
  await db
    .insert(aiUsage)
    .values({ orgId, day, tokensIn: usage.tokensIn, tokensOut: usage.tokensOut })
    .onConflictDoUpdate({
      target: [aiUsage.orgId, aiUsage.day],
      set: {
        tokensIn: sql`${aiUsage.tokensIn} + excluded.tokens_in`,
        tokensOut: sql`${aiUsage.tokensOut} + excluded.tokens_out`,
      },
    });
}

/**
 * Inbox copies of `threadId` that automated spam triage may move to Junk. Never includes Sent,
 * Trash or Junk copies.
 */
export async function threadSpamTargets(db: Ex, threadId: string) {
  const rows = await db
    .select({
      folder: mailboxFolders.path,
      role: mailboxFolders.role,
      uidValidity: mailboxFolders.uidvalidity,
      uid: messageLocations.imapUid,
    })
    .from(messageLocations)
    .innerJoin(messages, eq(messages.id, messageLocations.messageId))
    .innerJoin(mailboxFolders, eq(mailboxFolders.id, messageLocations.folderId))
    .where(
      and(
        eq(messages.threadId, threadId),
        eq(mailboxFolders.role, "inbox"),
        isNotNull(mailboxFolders.uidvalidity),
      ),
    )
    .orderBy(asc(mailboxFolders.path), asc(messageLocations.imapUid));
  return groupFolderTargets(rows);
}

export async function markThreadArchived(db: Ex, threadId: string) {
  await db
    .update(threads)
    .set({ archived: true, updatedAt: new Date() })
    .where(eq(threads.id, threadId));
}

export async function markTriagePaused(db: Db, threadId: string, until: Date) {
  await db
    .update(threads)
    .set({ triagePausedUntil: until, updatedAt: new Date() })
    .where(eq(threads.id, threadId));
}
