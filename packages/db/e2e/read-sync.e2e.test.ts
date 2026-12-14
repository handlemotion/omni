import { eq } from "drizzle-orm";
import { afterAll, expect, test } from "vitest";
import { addLocation, setLocationFlags } from "../src/mail/folder-sync.ts";
import { forMember } from "../src/for-member.ts";
import { threadActionTargets } from "../src/mail/member-mail.ts";
import { mailActions, mailboxes, threadState } from "../src/schema/index.ts";
import { createThread, enqueueAction, upsertFolder, upsertMessage } from "../src/mail/writers.ts";
import { createMailbox, createMember, createOrg, createTestDatabase, grant } from "./support.ts";

const { db, teardown } = await createTestDatabase();
afterAll(teardown);

const org = await createOrg(db, "read-sync-org");
const member = await createMember(db, org.id, "ana");
const mailbox = await createMailbox(db, org.id, "ana@read-sync.test");
await db
  .update(mailboxes)
  .set({ kind: "personal", provider: "imap" })
  .where(eq(mailboxes.id, mailbox.id));
await grant(db, org.id, mailbox.id, member.id);
const inbox = await upsertFolder(db, {
  orgId: org.id,
  mailboxId: mailbox.id,
  path: "INBOX",
  role: "inbox",
  uidvalidity: 1,
  uidnext: 100,
  highestModseq: 1n,
});

let uid = 0;
async function deliver(threadId: string) {
  uid += 1;
  const message = await upsertMessage(db, {
    orgId: org.id,
    mailboxId: mailbox.id,
    threadId,
    messageIdHeader: `<${uid}@read-sync.test>`,
    fromAddress: "notifications@stripe.test",
    sentAt: new Date(Date.UTC(2026, 11, 13, 9, uid)),
  });
  await addLocation(db, {
    orgId: org.id,
    mailboxId: mailbox.id,
    folderId: inbox.id,
    uid,
    messageId: message.id,
    flags: [],
    modseq: null,
    report: false,
  });
  return uid;
}

const flag = (uids: number[], flags: string[]) =>
  setLocationFlags(db, {
    mailboxId: mailbox.id,
    path: "INBOX",
    changes: uids.map((u) => ({ uid: u, flags, modseq: null })),
  });

async function readOf(threadId: string) {
  const [row] = await db
    .select({ read: threadState.read })
    .from(threadState)
    .where(eq(threadState.threadId, threadId));
  return row?.read;
}

async function markRead(threadId: string, read: boolean, key: string) {
  await forMember(db, member.id).setThreadState(threadId, { read });
  const found = await threadActionTargets(db, member.id, threadId);
  const actions = [];
  for (const target of found!.targets) {
    const { role: _role, ...payload } = target;
    actions.push(
      await enqueueAction(db, {
        orgId: org.id,
        mailboxId: mailbox.id,
        memberId: member.id,
        requestId: null,
        idempotencyKey: `${key}:${payload.folder}`,
        kind: read ? "mark_read" : "mark_unread",
        payload,
      }),
    );
  }
  return actions;
}

test("a sync before the queued \\Seen write lands keeps the thread read; once the write is gone the host wins", async () => {
  const threadId = await createThread(db, {
    orgId: org.id,
    mailboxId: mailbox.id,
    subjectKey: "webhook-delivery-issues",
    lastMessageAt: new Date(Date.UTC(2026, 11, 13, 9, 2)),
  });
  const first = await deliver(threadId);
  const second = await deliver(threadId);
  const actions = await markRead(threadId, true, "read-1");
  expect(await readOf(threadId)).toBe(true);

  await flag([second], ["\\Flagged"]);
  expect(await readOf(threadId)).toBe(true);

  for (const action of actions) {
    await db.update(mailActions).set({ status: "failed" }).where(eq(mailActions.id, action.id));
  }
  await flag([first], ["\\Flagged"]);
  expect(await readOf(threadId)).toBe(false);
});

test("an unread chosen in Wok is not undone by a sync of copies that are still \\Seen", async () => {
  const threadId = await createThread(db, {
    orgId: org.id,
    mailboxId: mailbox.id,
    subjectKey: "receipt",
    lastMessageAt: new Date(Date.UTC(2026, 11, 13, 10)),
  });
  const only = await deliver(threadId);
  await flag([only], ["\\Seen"]);
  expect(await readOf(threadId)).toBe(true);

  await markRead(threadId, false, "unread-1");
  await flag([only], ["\\Seen", "\\Flagged"]);
  expect(await readOf(threadId)).toBe(false);
});
