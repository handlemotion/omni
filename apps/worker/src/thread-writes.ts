import {
  enqueueAction,
  forMember,
  setThreadArchived,
  threadActionTargets,
  type Db,
  type MailActionRequest,
} from "@omni/db";

export interface ThreadWriter {
  db: Db;
  memberId: string;
  requestId: string;
}

/**
 * Queues actions that each target one folder's copies, keyed by member, `key`, kind and folder,
 * so a retry under the same key queues nothing new. Returns the action ids.
 */
export async function enqueuePerFolder(
  writer: ThreadWriter,
  mailbox: { orgId: string; mailboxId: string },
  key: string,
  requests: Exclude<MailActionRequest, { kind: "send" | "forward_copy" }>[],
) {
  const actionIds: string[] = [];
  for (const request of requests) {
    const action = await enqueueAction(writer.db, {
      orgId: mailbox.orgId,
      mailboxId: mailbox.mailboxId,
      memberId: writer.memberId,
      requestId: writer.requestId,
      idempotencyKey: [writer.memberId, key, request.kind, request.payload.folder].join(":"),
      ...request,
    });
    actionIds.push(action.id);
  }
  return actionIds;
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
          found.mailboxProvider === "gmail" || undefined,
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

export type TriagePatch = Parameters<ReturnType<typeof forMember>["setThreadState"]>[1];

/**
 * The old Done and Later, kept only for iOS builds that still offer them: nothing on the web sets
 * them and the Inbox ignores them. Postgres only, except on a Google
 * account, where Done is Gmail's read. There, a thread that is now done has every
 * copy marked read, and one taken out of Done (or put in Later) has its newest message marked
 * unread, which is what keeps it out of Done when Gmail is synced again. Reconciliation sees
 * the state and queued flag writes in the same commit. Nothing is ever moved or deleted.
 * Null when the member cannot see the thread.
 */
export async function setTriage(
  writer: ThreadWriter,
  threadId: string,
  patch: TriagePatch,
  key: string,
) {
  return writer.db.transaction(async (db) => {
    const row = await forMember(db, writer.memberId).setThreadState(threadId, patch);
    if (!row) return null;
    const { state, where } = written(row);
    const kind = state.done ? "mark_read" : patch.doneThrough === null ? "mark_unread" : null;
    if (!kind) return { state, actionIds: [], where };
    const found = await threadActionTargets(
      db,
      writer.memberId,
      threadId,
      kind === "mark_unread" ? "newest" : (state.doneThrough ?? undefined),
    );
    const actionIds =
      found?.mailboxProvider === "gmail"
        ? await enqueueFlag({ ...writer, db }, found, kind, key, true)
        : [];
    return { state, actionIds, where };
  });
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
