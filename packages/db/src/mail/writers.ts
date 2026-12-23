import type { Executor } from "./conversation-core.ts";
import { and, desc, eq, inArray, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { Db } from "../client.ts";
import type { ActionPayload, MailActionKind } from "@omni/contracts";
import { attachments, mailActions, mailboxFolders, messages, threads } from "../schema/index.ts";
import { queueMailEvents } from "./pending-mail-events.ts";
import { addParticipants } from "./thread-participants.ts";

type NewMessage = Omit<
  typeof messages.$inferInsert,
  "id" | "searchVector" | "createdAt" | "updatedAt"
>;
type NewAttachment = Omit<
  typeof attachments.$inferInsert,
  "id" | "orgId" | "messageId" | "createdAt"
>;

export async function createThread(
  db: Db,
  input: Pick<
    typeof threads.$inferInsert,
    "orgId" | "mailboxId" | "subjectKey" | "lastMessageAt" | "providerThreadId"
  >,
) {
  const [row] = await db.insert(threads).values(input).returning({ id: threads.id });
  return row!.id;
}

/** The thread for a provider thread id (Gmail's X-GM-THRID) in the mailbox, if one exists. */
export async function findThreadByProviderId(db: Db, mailboxId: string, providerThreadId: string) {
  const [row] = await db
    .select({ id: threads.id })
    .from(threads)
    .where(and(eq(threads.mailboxId, mailboxId), eq(threads.providerThreadId, providerThreadId)));
  return row?.id ?? null;
}

/**
 * Gives a thread that has no provider thread id this one. False when it already has another: the
 * provider keeps them apart, so the message belongs in a thread of its own.
 */
export async function claimProviderThread(db: Db, threadId: string, providerThreadId: string) {
  const rows = await db
    .update(threads)
    .set({ providerThreadId })
    .where(
      and(
        eq(threads.id, threadId),
        or(isNull(threads.providerThreadId), eq(threads.providerThreadId, providerThreadId)),
      ),
    )
    .returning({ id: threads.id });
  return rows.length > 0;
}

/** Thread holding any of these Message-IDs in the mailbox, for In-Reply-To/References joins. */
export async function findThreadByMessageIds(db: Db, mailboxId: string, messageIds: string[]) {
  if (messageIds.length === 0) return null;
  const [row] = await db
    .select({ threadId: messages.threadId })
    .from(messages)
    .where(and(eq(messages.mailboxId, mailboxId), inArray(messages.messageIdHeader, messageIds)))
    .orderBy(desc(messages.sentAt))
    .limit(1);
  return row?.threadId ?? null;
}

/**
 * Inserts a message once per (mailbox_id, message_id_header). A repeat refreshes only where it
 * lives now (folder, UID, R2 key), so re-syncs and moves converge on one row. Attachments are
 * written with the first insert, and the thread's `last_message_at` only moves forward. Its from,
 * to and cc join the thread's participants every time, after that update has locked
 * the thread row, so a concurrent `rederiveParticipants` cannot drop them.
 */
export async function upsertMessage(db: Db, input: NewMessage & { attachments?: NewAttachment[] }) {
  const { attachments: files = [], ...message } = input;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(messages)
      .values({
        ...message,
        sentByMemberId: sql`(select ${mailActions.memberId} from ${mailActions}
          where ${mailActions.mailboxId} = ${message.mailboxId} and ${mailActions.kind} = 'send'
            and ${mailActions.payload} ->> 'messageId' = ${message.messageIdHeader}
          limit 1)`,
      })
      .onConflictDoUpdate({
        target: [messages.mailboxId, messages.messageIdHeader],
        set: {
          sentByMemberId: sql`coalesce(${messages.sentByMemberId}, excluded.sent_by_member_id)`,
          folderId: sql`coalesce(excluded.folder_id, ${messages.folderId})`,
          imapUid: sql`coalesce(excluded.imap_uid, ${messages.imapUid})`,
          r2Key: sql`coalesce(excluded.r2_key, ${messages.r2Key})`,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: messages.id,
        threadId: messages.threadId,
        inserted: sql<boolean>`xmax = 0`,
      });
    const { id, threadId, inserted } = row!;

    if (inserted && files.length > 0) {
      await tx
        .insert(attachments)
        .values(files.map((file) => ({ ...file, orgId: message.orgId, messageId: id })));
    }
    await tx
      .update(threads)
      .set({
        lastMessageAt: sql`greatest(${threads.lastMessageAt}, ${message.sentAt.toISOString()}::timestamptz)`,
      })
      .where(eq(threads.id, threadId));
    await addParticipants(tx, [{ ...message, threadId }]);
    return { id, threadId, inserted };
  });
}

/**
 * A stored message's List-Unsubscribe, from its headers as parsed again by a sync. Messages
 * indexed before these columns existed pick them up on a re-sync; an unchanged row is not
 * written.
 */
export async function refreshListUnsubscribe(
  db: Db,
  messageId: string,
  input: { listUnsubscribe: string[]; listUnsubscribeOneClick: boolean },
) {
  await db
    .update(messages)
    .set({ ...input, updatedAt: new Date() })
    .where(
      and(
        eq(messages.id, messageId),
        or(
          sql`${messages.listUnsubscribe} is distinct from ${sql.param(input.listUnsubscribe, messages.listUnsubscribe)}`,
          sql`${messages.listUnsubscribeOneClick} is distinct from ${input.listUnsubscribeOneClick}`,
        ),
      ),
    );
}

/** Saves a folder's sync position, creating the folder on first sight. */
export async function upsertFolder(
  db: Db,
  input: Pick<
    typeof mailboxFolders.$inferInsert,
    "orgId" | "mailboxId" | "path" | "role" | "uidvalidity" | "uidnext" | "highestModseq"
  >,
) {
  const now = new Date();
  const [row] = await db
    .insert(mailboxFolders)
    .values({ ...input, syncedAt: now })
    .onConflictDoUpdate({
      target: [mailboxFolders.mailboxId, mailboxFolders.path],
      set: {
        role: input.role,
        uidvalidity: input.uidvalidity,
        uidnext: input.uidnext,
        highestModseq: input.highestModseq,
        syncedAt: now,
        updatedAt: now,
      },
    })
    .returning();
  return row!;
}

/** An action kind with the payload `@omni/contracts` defines for it; one never pairs with another's. */
export type MailActionRequest = {
  [K in MailActionKind]: { kind: K; payload: ActionPayload<K> };
}[MailActionKind];

/** One outbox row to add. */
export type NewMailAction = Pick<
  typeof mailActions.$inferInsert,
  "orgId" | "mailboxId" | "memberId" | "idempotencyKey" | "requestId"
> &
  MailActionRequest;

/** Adds an action to the outbox. A repeated idempotency key returns the existing row. */
export async function enqueueAction(db: Executor, input: NewMailAction) {
  const [created] = await db
    .insert(mailActions)
    .values(input)
    .onConflictDoNothing({ target: mailActions.idempotencyKey })
    .returning();
  if (created) return created;
  const [existing] = await db
    .select()
    .from(mailActions)
    .where(eq(mailActions.idempotencyKey, input.idempotencyKey));
  return existing!;
}

/**
 * Claims up to `limit` due actions for one worker. `FOR UPDATE SKIP LOCKED` keeps concurrent
 * claimers off each other's rows. A `running` row whose lease is older than `leaseMs` belongs to
 * a worker that died and is claimed again.
 */
export async function claimActions(db: Db, options: { limit?: number; leaseMs?: number } = {}) {
  const { limit = 10, leaseMs = 5 * 60_000 } = options;
  const due = db
    .select({ id: mailActions.id })
    .from(mailActions)
    .where(
      or(
        and(eq(mailActions.status, "pending"), lte(mailActions.runAfter, sql`now()`)),
        and(
          eq(mailActions.status, "running"),
          lt(mailActions.lockedAt, sql`now() - make_interval(secs => ${leaseMs / 1000})`),
        ),
      ),
    )
    .orderBy(mailActions.runAfter)
    .limit(limit)
    .for("update", { skipLocked: true });
  return db
    .update(mailActions)
    .set({
      status: "running",
      attempts: sql`${mailActions.attempts} + 1`,
      lockedAt: sql`now()`,
      updatedAt: new Date(),
    })
    .where(inArray(mailActions.id, due))
    .returning();
}

/**
 * Marks a claimed action done and queues `action.succeeded` for the member who asked for it, in
 * one transaction. Returns false if it was not running (e.g. lease lost).
 */
export async function completeAction(db: Db, id: string) {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(mailActions)
      .set({ status: "done", completedAt: sql`now()`, lockedAt: null, lastError: null })
      .where(and(eq(mailActions.id, id), eq(mailActions.status, "running")))
      .returning({
        actionId: mailActions.id,
        orgId: mailActions.orgId,
        mailboxId: mailActions.mailboxId,
        memberId: mailActions.memberId,
        kind: mailActions.kind,
      });
    if (!row) return false;
    const { memberId, ...action } = row;
    if (memberId) await queueMailEvents(tx, [{ type: "action.succeeded", ...action, memberId }]);
    return true;
  });
}
