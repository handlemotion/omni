import {
  enqueueAction,
  forMember,
  markThreadArchived,
  setThreadArchived,
  threadActionTargets,
  type Db,
  type Executor,
  type MailActionRequest,
} from "@omni/db";

export interface ThreadWriter {
  db: Db;
  memberId: string;
  requestId: string;
}

export interface OutboxWriter {
  db: Executor;
  memberId: string | null;
  requestId: string | null;
}

/**
 * Queues actions that each target one folder's copies, keyed so a retry under the same key queues
 * nothing new. Returns the action ids.
 */
export async function enqueuePerFolder(
  writer: OutboxWriter,
  mailbox: { orgId: string; mailboxId: string },
  key: string,
  requests: Exclude<MailActionRequest, { kind: "send" | "forward_copy" }>[],
) {
  const scope = writer.memberId ?? "ai";
  const actionIds: string[] = [];
  for (const request of requests) {
    const action = await enqueueAction(writer.db, {
      orgId: mailbox.orgId,
      mailboxId: mailbox.mailboxId,
      memberId: writer.memberId,
      requestId: writer.requestId,
      idempotencyKey: [scope, key, request.kind, request.payload.folder].join(":"),
      ...request,
    });
    actionIds.push(action.id);
  }
  return actionIds;
}

/** Archives `threadId` and queues IMAP `spam` moves for each target copy. */
export async function archiveAsSpam(
  writer: OutboxWriter,
  mailbox: { orgId: string; mailboxId: string },
  threadId: string,
  key: string,
  targets: ThreadTargets,
) {
  if (targets.length === 0) return [];
  await markThreadArchived(writer.db, threadId);
  return enqueuePerFolder(
    writer,
    mailbox,
    key,
    targets.map(({ role: _role, ...target }) => ({ kind: "spam", payload: target })),
  );
}

type StateRow = NonNullable<Awaited<ReturnType<ReturnType<typeof forMember>["setThreadState"]>>>;

function written({ orgId, mailboxId, ...state }: StateRow) {
  return { state, where: { orgId, mailboxId } };
}

/**
 * Read or unread for this member. On a personal mailbox it also syncs the IMAP \Seen flag; a
 * shared mailbox never changes it (spec: "Sync rules"). On a Google account the flag carries
 * `done`, which is how the mail service lets a read change reach Gmail. Null when the member
 * cannot see the thread.
 */
export async function markRead(writer: ThreadWriter, threadId: string, read: boolean, key: string) {
  const row = await forMember(writer.db, writer.memberId).setThreadState(threadId, { read });
  if (!row) return null;
  const { state, where } = written(row);
  const found = await threadActionTargets(writer.db, writer.memberId, threadId);
  const actionIds =
    found?.mailboxKind === "personal"
      ? await enqueueFlag(
          writer,
          found,
          read ? "mark_read" : "mark_unread",
          key,
          found.mailboxProvider === "gmail" ||
            found.mailboxProvider === "microsoft" ||
            found.mailboxProvider === "icloud" ||
            undefined,
        )
      : [];
  return { state, actionIds, where };
}

/**
 * Marks read the unread threads `unread()` lists, a page at a time, until none is left or `limit`
 * are done: `markRead` for each, keyed per thread so a retry queues nothing new. `more` says
 * unread ones may remain past `limit`.
 */
export async function markAllRead(
  writer: ThreadWriter,
  unread: () => Promise<{ id: string }[]>,
  key: string,
  limit = 500,
) {
  const marked: (NonNullable<Awaited<ReturnType<typeof markRead>>> & { threadId: string })[] = [];
  const tried = new Set<string>();
  while (marked.length < limit) {
    const page = (await unread()).filter(({ id }) => !tried.has(id));
    if (!page.length) return { marked, more: false };
    for (const { id } of page) {
      tried.add(id);
      const done = await markRead(writer, id, true, `${key}:${id}`);
      if (done) marked.push({ ...done, threadId: id });
    }
  }
  return { marked, more: true };
}

type Found = NonNullable<Awaited<ReturnType<typeof threadActionTargets>>>;

function enqueueFlag(
  writer: ThreadWriter,
  found: Found,
  kind: "mark_read" | "mark_unread",
  key: string,
  done?: true,
) {
  return enqueuePerFolder(
    writer,
    found,
    key,
    found.targets.map(({ role: _role, ...target }) => ({
      kind,
      payload: done ? { ...target, done } : target,
    })),
  );
}

/** Where a thread's mail is: each folder's copies, as the outbox targets them. */
export type ThreadTargets = NonNullable<Awaited<ReturnType<typeof threadActionTargets>>>["targets"];

/**
 * Archives the thread: Postgres now (every member's app updates at once), and an outbox move out
 * of each folder that is not already Archive or Trash. `key` may be derived from where the mail
 * is, so the same archive repeats only once the mail has moved. Null when the member cannot see it.
 */
export async function archiveThread(
  writer: ThreadWriter,
  threadId: string,
  key: string | ((targets: ThreadTargets) => Promise<string>),
) {
  const found = await threadActionTargets(writer.db, writer.memberId, threadId);
  if (!found) return null;
  const actionKey = typeof key === "string" ? key : await key(found.targets);
  await setThreadArchived(writer.db, writer.memberId, threadId, true);
  const actionIds = await enqueuePerFolder(
    writer,
    found,
    actionKey,
    found.targets
      .filter(({ role }) => role !== "archive" && role !== "trash")
      .map(({ role: _role, ...target }) => ({ kind: "archive", payload: target })),
  );
  return { actionIds, mailboxId: found.mailboxId };
}
