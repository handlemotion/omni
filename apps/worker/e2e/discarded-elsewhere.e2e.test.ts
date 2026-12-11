import { randomUUID } from "node:crypto";
import { schema } from "@omni/db";
import { and, eq } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { createTransport } from "nodemailer";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  greenmail,
  startOnboardingStack,
  waitFor,
  type OnboardingStack,
} from "./onboarding-stack.ts";
import { WEB_ORIGIN } from "./support.ts";

let stack: OnboardingStack;

beforeAll(async () => {
  stack = await startOnboardingStack({ outboxIntervalMs: 300 });
});

afterAll(async () => {
  await stack?.stop();
});

interface Answer {
  status: string;
  events: { kind: string; actorMemberId: string | null; data: Record<string, unknown> }[];
}

async function call(cookie: string, method: "GET" | "POST", path: string) {
  const response = await fetch(new URL(`/api${path}`, stack.worker.url), {
    method,
    headers: {
      cookie,
      origin: WEB_ORIGIN,
      "content-type": "application/json",
      "idempotency-key": `discarded-${randomUUID()}`,
    },
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as Answer };
}

async function deliver(mail: {
  from: string;
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string;
  headers?: Record<string, string>;
}) {
  const transport = createTransport({
    host: greenmail.host,
    port: greenmail.smtpPort,
    secure: false,
  });
  try {
    await transport.sendMail({
      ...mail,
      ...(mail.inReplyTo ? { references: [mail.inReplyTo] } : {}),
    });
  } finally {
    transport.close();
  }
}

async function mailApp<T>(user: string, task: (client: ImapFlow) => Promise<T>) {
  const client = new ImapFlow({
    host: greenmail.host,
    port: greenmail.imapPort,
    secure: false,
    auth: { user, pass: "unused" },
    logger: false,
  });
  await client.connect();
  try {
    return await task(client);
  } finally {
    await client.logout();
  }
}

async function folderSubjects(user: string, path: string) {
  return mailApp(user, async (client) => {
    const exists = (await client.list()).some((folder) => folder.path === path);
    if (!exists) return [];
    const lock = await client.getMailboxLock(path);
    try {
      const subjects: string[] = [];
      for await (const message of client.fetch("1:*", { envelope: true })) {
        subjects.push(message.envelope?.subject ?? "");
      }
      return subjects;
    } catch {
      return [];
    } finally {
      lock.release();
    }
  });
}

test("a conversation deleted in another mail app is gone", async () => {
  const { db } = stack.database;
  const owner = await stack.workspaceWithDomain();
  const support = `support@${owner.domain}`;
  const created = await stack.api(owner.jar, "POST", "/onboarding/mailboxes", {
    domainId: owner.domainId,
    localPart: "support",
    login: {
      password: "app-password",
      imap: { host: greenmail.host, port: greenmail.imapPort },
      smtp: { host: greenmail.host, port: greenmail.smtpPort },
    },
  });
  const mailboxId = created.body.mailboxId as string;
  await waitFor(async () => {
    const [row] = await db
      .select({ status: schema.mailboxes.status })
      .from(schema.mailboxes)
      .where(eq(schema.mailboxes.id, mailboxId));
    return row?.status === "active";
  });
  const ana = owner.jar.header;
  const subject = `Win a cruise ${randomUUID().slice(0, 6)}`;
  await deliver({ from: "promo@outside.test", to: support, subject, text: "Click here." });
  const threadId = await waitFor(async () => {
    const [row] = await db
      .select({ id: schema.messages.threadId })
      .from(schema.messages)
      .where(and(eq(schema.messages.mailboxId, mailboxId), eq(schema.messages.subject, subject)));
    return row?.id;
  });
  await waitFor(
    async () => (await call(ana, "GET", `/threads/${threadId}/conversation`)).status === 200,
  );

  await mailApp(support, async (client) => {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ subject }, { uid: true })) || [];
      expect(uids).toHaveLength(1);
      await client.messageDelete(uids, { uid: true });
    } finally {
      lock.release();
    }
  });
  await stack.service.supervisor.syncAll();
  await stack.service.supervisor.syncAll();

  expect((await call(ana, "GET", `/threads/${threadId}/conversation`)).status).toBe(404);
});

test("a conversation moved to Trash in another mail app is resolved, and a reopen sticks", async () => {
  const { db } = stack.database;
  const owner = await stack.workspaceWithDomain();
  const support = `support@${owner.domain}`;
  const created = await stack.api(owner.jar, "POST", "/onboarding/mailboxes", {
    domainId: owner.domainId,
    localPart: "support",
    login: {
      password: "app-password",
      imap: { host: greenmail.host, port: greenmail.imapPort },
      smtp: { host: greenmail.host, port: greenmail.smtpPort },
    },
  });
  const mailboxId = created.body.mailboxId as string;
  await waitFor(async () => {
    const [row] = await db
      .select({ status: schema.mailboxes.status })
      .from(schema.mailboxes)
      .where(eq(schema.mailboxes.id, mailboxId));
    return row?.status === "active";
  });
  const ana = owner.jar.header;
  const subject = `Win a cruise ${randomUUID().slice(0, 6)}`;
  await deliver({ from: "promo@outside.test", to: support, subject, text: "Click here." });
  const threadId = await waitFor(async () => {
    const [row] = await db
      .select({ id: schema.messages.threadId })
      .from(schema.messages)
      .where(and(eq(schema.messages.mailboxId, mailboxId), eq(schema.messages.subject, subject)));
    return row?.id;
  });
  const conversation = async () =>
    (await call(ana, "GET", `/threads/${threadId}/conversation`)).body as unknown as {
      status: string;
      events: { kind: string; actorMemberId: string | null; data: Record<string, unknown> }[];
    };

  await mailApp(support, async (client) => {
    await client.mailboxCreate("Trash").catch(() => {});
    const lock = await client.getMailboxLock("INBOX");
    try {
      const uids = (await client.search({ subject }, { uid: true })) || [];
      expect(uids).toHaveLength(1);
      await client.messageMove(uids, "Trash", { uid: true });
    } finally {
      lock.release();
    }
  });
  await stack.service.supervisor.syncAll();
  await stack.service.supervisor.syncAll();

  await waitFor(async () => (await conversation()).status === "resolved");
  expect((await conversation()).events.filter((e) => e.kind === "status")).toEqual([
    expect.objectContaining({
      actorMemberId: null,
      data: expect.objectContaining({ to: "resolved", reason: "discarded_elsewhere" }),
    }),
  ]);
  expect(await folderSubjects(support, "Trash")).toContain(subject);

  expect((await call(ana, "POST", `/threads/${threadId}/reopen`)).status).toBe(200);
  await stack.service.supervisor.syncAll();
  await stack.service.supervisor.syncAll();
  expect((await conversation()).status).toBe("open");
});
