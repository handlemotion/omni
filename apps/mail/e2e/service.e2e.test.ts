import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { schema } from "@omni/db";
import { createMember, createOrg } from "@omni/db/testing";
import { and, eq } from "drizzle-orm";
import type { ImapFlow } from "imapflow";
import {
  GOOGLE_DISCONNECT_PATH,
  ICLOUD_DISCONNECT_PATH,
  MAIL_EVENTS_PATH,
  MAIL_PING_PATH,
  MICROSOFT_DISCONNECT_PATH,
  type MailEvent,
  mailEventsBodySchema,
} from "@omni/contracts";
import { parseKeyring, signRequest, verifyRequest } from "@omni/crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { sealCredentials } from "../src/credentials.ts";
import { createLogger } from "../src/log.ts";
import { deterministicMessageId } from "../src/outbox.ts";
import { type MailService, startService } from "../src/service.ts";
import {
  actionRow,
  createTestDatabase,
  accessRows,
  enqueue,
  mailboxesOf,
  mailboxStatus,
  messageRows,
  seedMailbox,
  seedOwner,
  setCredentials,
  stored,
  type TestDb,
} from "./support/db.ts";
import { deliver, GREENMAIL_PASSWORD, mailbox, otherClient, waitFor } from "./support/greenmail.ts";
import { createTestBucket } from "./support/objects.ts";
import { testServiceConfig } from "./support/service-config.ts";

const secret = randomBytes(32).toString("hex");
const keyringSecret = `k1:${randomBytes(32).toString("base64")}`;
const keyring = parseKeyring(keyringSecret);
const greenmailHost = process.env.GREENMAIL_HOST ?? "localhost";
const greenmailImapPort = process.env.GREENMAIL_IMAP_PORT ?? "3143";
const greenmailSmtpPort = process.env.GREENMAIL_SMTP_PORT ?? "3025";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let bucket: Awaited<ReturnType<typeof createTestBucket>>;
let worker: Server;
let workerUrl: string;
let received: MailEvent[] = [];
const eventWaiters = new Set<() => void>();

async function heard(check: () => boolean) {
  const held = Promise.withResolvers<void>();
  const test = () => check() && held.resolve();
  eventWaiters.add(test);
  test();
  await held.promise.finally(() => eventWaiters.delete(test));
}
let workerRejected = 0;
let workerDown = false;
let workerUnavailable = 0;

let drained = new Set<string>();
const drainWaiters = new Set<() => void>();
const unreadable: (string | undefined)[] = [];
const serviceLogger = createLogger(
  "debug",
  {},
  {
    write(line) {
      const entry = JSON.parse(line) as { level: string; event: string; mailboxId?: string };
      if (entry.event === "outbox.drained" && entry.mailboxId) {
        drained.add(entry.mailboxId);
        for (const waiter of drainWaiters) waiter();
      }
      if (entry.event === "mailbox.credentials_unreadable") unreadable.push(entry.mailboxId);
      if (entry.level === "error" || process.env.E2E_LOG_LEVEL === "debug") {
        process.stdout.write(`${line}\n`);
      }
    },
  },
);

let service: MailService | null = null;
let http: ReturnType<typeof serve> | null = null;
let serviceUrl = "";

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  bucket = await createTestBucket();
  worker = createServer(async (req, res) => {
    if (workerDown) {
      workerUnavailable++;
      res.writeHead(503).end();
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString();
    const verified = await verifyRequest({
      secret,
      method: req.method ?? "",
      path: req.url ?? "",
      body,
      headers: new Headers(req.headers as Record<string, string>),
    });
    const parsed = mailEventsBodySchema.safeParse(JSON.parse(body || "null"));
    if (req.url !== MAIL_EVENTS_PATH || !verified.ok || !parsed.success) {
      workerRejected++;
      res.writeHead(401).end();
      return;
    }
    received.push(...parsed.data.events);
    for (const waiter of eventWaiters) waiter();
    res.writeHead(202).end();
  });
  await new Promise<void>((resolve) => worker.listen(0, "127.0.0.1", resolve));
  workerUrl = `http://127.0.0.1:${(worker.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => worker.close(resolve));
  await database.teardown();
});

beforeEach(() => {
  received = [];
  workerRejected = 0;
  workerDown = false;
  workerUnavailable = 0;
});

afterEach(async () => {
  await stopService();
});

async function startMailService(env: NodeJS.ProcessEnv = {}) {
  const config = testServiceConfig(
    {
      databaseUrl: database.url,
      credentialsKey: keyringSecret,
      hmacSecret: secret,
      workerUrl,
      bucket: bucket.options,
    },
    env,
  );
  drained = new Set();
  service = await startService(config, serviceLogger);
  const server = serve({ fetch: service.app.fetch, port: 0, hostname: "127.0.0.1" });
  http = server;
  await new Promise<void>((resolve) => server.once("listening", () => resolve()));
  serviceUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return service;
}

async function stopService() {
  await new Promise((resolve) => (http ? http.close(resolve) : resolve(undefined)));
  http = null;
  await service?.stop();
  service = null;
}

async function seedConnectable(kind: "personal" | "shared" = "personal") {
  const seeded = await seedMailbox(db, { kind });
  const { box } = seeded;
  const credentialsEnc = await sealCredentials(keyring, box.id, {
    user: box.user,
    pass: GREENMAIL_PASSWORD,
    imap: box.imap,
    smtp: box.smtp,
  });
  await setCredentials(db, box.id, credentialsEnc);
  return seeded;
}

async function connected(mailboxId: string) {
  await waitFor(async () => (await mailboxStatus(db, mailboxId)) === "active");
  const done = Promise.withResolvers<void>();
  const check = () => drained.has(mailboxId) && done.resolve();
  drainWaiters.add(check);
  check();
  await done.promise.finally(() => drainWaiters.delete(check));
}

async function ping(init: { headers?: Record<string, string>; path?: string } = {}) {
  return fetch(`${serviceUrl}${init.path ?? MAIL_PING_PATH}`, {
    method: "POST",
    headers: init.headers,
  });
}

describe("mail service end to end", () => {
  it("indexes mail sent over SMTP within 5s and reports it to the Worker, signed", async () => {
    const { box, orgId } = await seedConnectable();
    await startMailService();
    await connected(box.id);

    const sentAt = Date.now();
    await deliver(box.address, "pipeline check");
    const [row] = await waitFor(async () => {
      const rows = await stored(db, box.id, "INBOX");
      return rows.length > 0 && rows;
    }, 5_000);
    expect(Date.now() - sentAt).toBeLessThan(5_000);
    expect(row).toMatchObject({ subject: "pipeline check", cleanText: "body of pipeline check" });
    const raw = await bucket.objects.get(row?.r2Key ?? "missing");
    expect(Buffer.from(raw ?? []).toString()).toContain("Subject: pipeline check");

    await heard(() => received.length > 0);
    expect(received).toEqual([
      {
        type: "message.created",
        orgId,
        mailboxId: box.id,
        threadId: row?.threadId,
        messageId: row?.messageId,
        folderRole: "inbox",
      },
    ]);
    expect(workerRejected).toBe(0);

    await deliver(box.address, "Re: pipeline check", { inReplyTo: row?.messageIdHeader });
    const reply = await waitFor(async () =>
      (await stored(db, box.id, "INBOX")).find((r) => r.subject === "Re: pipeline check"),
    );
    expect(reply.threadId).toBe(row?.threadId);
  });

  it("re-syncs after a restart without duplicate rows or repeated events", async () => {
    const { box } = await seedConnectable();
    for (const n of [1, 2]) await deliver(box.address, `before restart ${n}`);
    await startMailService();
    await connected(box.id);
    await heard(() => received.length === 2);
    await stopService();

    await deliver(box.address, "while down");
    received = [];
    await startMailService();
    await connected(box.id);
    await heard(() => received.length >= 1);
    await deliver(box.address, "after restart");
    await heard(() => received.length >= 2);

    expect(received.map((e) => e.type)).toEqual(["message.created", "message.created"]);
    const rows = await messageRows(db, box.id);
    expect(rows.map((r) => r.subject).toSorted()).toEqual([
      "after restart",
      "before restart 1",
      "before restart 2",
      "while down",
    ]);
  });

  it("never loses new mail's event: a Worker outage and a restart still deliver it once", async () => {
    const { box, orgId } = await seedConnectable();
    workerDown = true;
    await startMailService();
    await connected(box.id);

    await deliver(box.address, "during the outage");
    const [row] = await waitFor(async () => {
      const rows = await stored(db, box.id, "INBOX");
      return rows.length > 0 && rows;
    });
    await waitFor(() => workerUnavailable > 0);
    await stopService();
    expect(received).toEqual([]);

    workerDown = false;
    await startMailService();
    await heard(() => received.length > 0);
    expect(received).toEqual([
      {
        type: "message.created",
        orgId,
        mailboxId: box.id,
        threadId: row?.threadId,
        messageId: row?.messageId,
        folderRole: "inbox",
      },
    ]);
    await waitFor(async () => (await messageRows(db, box.id))[0]?.notifyPending === false);
  });

  it("never loses a failed action's event: a Worker outage and a restart still deliver it once", async () => {
    const seeded = await seedConnectable();
    const { box } = seeded;
    workerDown = true;
    await startMailService();
    await connected(box.id);

    const stale = await enqueue(db, seeded, {
      kind: "move",
      idempotencyKey: `stale-move-outage-${box.id}`,
      payload: { folder: "INBOX", uidValidity: "1", uids: [1], destination: "Archive" },
    });
    await service?.supervisor.ping();
    expect((await actionRow(db, stale.id)).status).toBe("failed");
    await waitFor(() => workerUnavailable > 0);
    await stopService();
    expect(received).toEqual([]);

    workerDown = false;
    await startMailService();
    await heard(() => received.length > 0);
    expect(received).toEqual([
      {
        type: "action.failed",
        orgId: seeded.orgId,
        mailboxId: box.id,
        actionId: stale.id,
        memberId: seeded.ownerId,
        error: expect.stringContaining("UIDVALIDITY"),
        requestId: null,
      },
    ]);
    await waitFor(
      async () =>
        (
          await db
            .select()
            .from(schema.pendingMailEvents)
            .where(eq(schema.pendingMailEvents.mailboxId, box.id))
        ).length === 0,
    );
  });

  it("a send held for undo leaves when its window ends, not at the next poll", async () => {
    const seeded = await seedConnectable();
    const { box } = seeded;
    const recipient = mailbox();
    await startMailService();
    await connected(box.id);

    const action = await enqueue(db, seeded, {
      kind: "send",
      idempotencyKey: `undo-send-${box.id}`,
      payload: { from: box.address, to: [recipient.address], subject: "after undo", text: "hi" },
    });
    const runAfter = new Date(Date.now() + 2_000);
    await db
      .update(schema.mailActions)
      .set({ runAfter })
      .where(eq(schema.mailActions.id, action.id));
    const queuedAt = Date.now();
    const valid = await signRequest({
      secret,
      method: "POST",
      path: MAIL_PING_PATH,
      nonce: randomUUID(),
    });
    expect((await ping({ headers: valid })).status).toBe(202);

    await waitFor(async () => (await actionRow(db, action.id)).status === "done", 10_000);
    expect(Date.now() - queuedAt).toBeLessThan(6_000);
    const sent = await actionRow(db, action.id);
    expect(sent.smtpAcceptedAt?.getTime()).toBeGreaterThanOrEqual(runAfter.getTime());
  });

  it("rejects forged, expired and replayed pings; a valid ping runs the outbox", async () => {
    const seeded = await seedConnectable();
    const { box } = seeded;
    const recipient = mailbox();
    await startMailService();
    await connected(box.id);

    const action = await enqueue(db, seeded, {
      kind: "send",
      idempotencyKey: `ping-send-${box.id}`,
      payload: { from: box.address, to: [recipient.address], subject: "via ping", text: "hi" },
    });

    const forged = await signRequest({
      secret: randomBytes(32).toString("hex"),
      method: "POST",
      path: MAIL_PING_PATH,
    });
    const expired = await signRequest({
      secret,
      method: "POST",
      path: MAIL_PING_PATH,
      timestamp: Math.floor(Date.now() / 1000) - 3600,
    });
    const otherPath = await signRequest({ secret, method: "POST", path: "/elsewhere" });
    expect((await ping()).status).toBe(401);
    expect((await ping({ headers: forged })).status).toBe(401);
    expect((await ping({ headers: expired })).status).toBe(401);
    expect((await ping({ headers: otherPath })).status).toBe(401);
    expect((await actionRow(db, action.id)).status).toBe("pending");

    const valid = await signRequest({
      secret,
      method: "POST",
      path: MAIL_PING_PATH,
      nonce: randomUUID(),
    });
    expect((await ping({ headers: valid })).status).toBe(202);
    expect((await ping({ headers: valid })).status).toBe(401);

    await waitFor(async () => (await actionRow(db, action.id)).status === "done", 10_000);

    const messageId = deterministicMessageId(action.idempotencyKey, box.address);
    const sent = await stored(db, box.id, "Sent");
    expect(sent.map((r) => r.messageIdHeader)).toEqual([messageId]);
    expect((await messageRows(db, box.id)).map((r) => r.messageIdHeader)).toEqual([messageId]);
    await heard(() => received.length >= 3);
    await deliver(box.address, "after the send");
    await heard(() =>
      received.some((e) => e.type === "message.created" && e.folderRole === "inbox"),
    );
    expect(received).toHaveLength(4);
    expect(received).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "action.succeeded", actionId: action.id }),
        expect.objectContaining({ folderRole: "sent", messageId: sent[0]?.messageId }),
        expect.objectContaining({ type: "threads.changed", threadIds: [sent[0]?.threadId] }),
        expect.objectContaining({ type: "message.created", folderRole: "inbox" }),
      ]),
    );
    const inRecipient = await otherClient(recipient, async (client) => {
      const status = await client.status("INBOX", { messages: true });
      return status ? status.messages : -1;
    });
    expect(inRecipient).toBe(1);
  });

  it("onboards a mailbox with mailbox:add; the running service connects it and indexes mail", async () => {
    const owner = await seedOwner(db);
    await startMailService();
    const address = `onboard-${randomUUID().slice(0, 8)}@omni.test`;
    const args = [
      "--org",
      owner.orgId,
      "--address",
      address,
      "--owner",
      owner.email.toUpperCase(),
      "--provider",
      "imap",
      "--imap",
      `${greenmailHost}:${greenmailImapPort}:plain`,
      "--smtp",
      `${greenmailHost}:${greenmailSmtpPort}:plain`,
    ];

    const first = await mailboxAdd(args, "app-password-1");
    expect(first).toMatchObject({ code: 0, stderr: expect.not.stringContaining("mailbox:add:") });
    const { mailboxId } = JSON.parse(first.stdout) as { mailboxId: string };
    expect(first.stderr).toContain("mail service pinged");
    await connected(mailboxId);
    await deliver(address, "first onboarded mail");
    await waitFor(async () => (await stored(db, mailboxId, "INBOX")).length === 1);

    const second = await mailboxAdd(args, "app-password-2");
    expect(second).toMatchObject({ code: 0, stderr: expect.not.stringContaining("mailbox:add:") });
    expect(JSON.parse(second.stdout)).toMatchObject({ mailboxId });
    expect(await mailboxesOf(db, owner.orgId)).toHaveLength(1);
    expect(await accessRows(db, mailboxId)).toEqual([
      expect.objectContaining({ memberId: owner.memberId, role: "owner" }),
    ]);

    const stranger = await mailboxAdd(
      [...args.slice(0, 3), `other-${address}`, "--owner", "nobody@example.test", ...args.slice(6)],
      "pw",
    );
    expect(stranger.code).toBe(1);
    expect(stranger.stderr).toContain("no member with email");
    expect(await mailboxesOf(db, owner.orgId)).toHaveLength(1);
  });
});

function mailboxAdd(args: string[], password: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(process.execPath, ["src/cli/mailbox-add.ts", ...args], {
      cwd: join(import.meta.dirname, ".."),
      env: {
        PATH: process.env.PATH,
        DATABASE_URL: database.url,
        MAIL_CREDENTIALS_KEY: keyringSecret,
        MAIL_SERVICE_URL: serviceUrl,
        MAIL_SERVICE_HMAC_SECRET: secret,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(password);
  });
}

describe("what the app learns about its own actions", () => {
  it("sends under the Worker's Message-ID, and reports an action that failed for good", async () => {
    const seeded = await seedConnectable();
    const { box } = seeded;
    const recipient = mailbox();
    await startMailService();
    await connected(box.id);

    const domain = box.address.split("@")[1];
    const chosen = `<${randomUUID()}@${domain}>`;
    const send = await enqueue(db, seeded, {
      kind: "send",
      idempotencyKey: `worker-id-send-${box.id}`,
      payload: {
        from: box.address,
        to: [recipient.address],
        subject: "pending",
        text: "hi",
        messageId: chosen,
      },
    });
    const stale = await enqueue(db, seeded, {
      kind: "move",
      idempotencyKey: `stale-move-${box.id}`,
      payload: { folder: "INBOX", uidValidity: "1", uids: [1], destination: "Archive" },
    });
    const headers = await signRequest({
      secret,
      method: "POST",
      path: MAIL_PING_PATH,
      nonce: randomUUID(),
    });
    expect((await ping({ headers })).status).toBe(202);

    await waitFor(async () => (await actionRow(db, send.id)).status === "done", 10_000);
    expect((await stored(db, box.id, "Sent")).map((r) => r.messageIdHeader)).toEqual([chosen]);

    await heard(() => received.some((e) => e.type === "action.succeeded"));
    expect(received.filter((e) => e.type === "action.succeeded")).toEqual([
      {
        type: "action.succeeded",
        orgId: seeded.orgId,
        mailboxId: box.id,
        actionId: send.id,
        memberId: seeded.ownerId,
        kind: "send",
      },
    ]);

    await heard(() => received.some((e) => e.type === "action.failed"));
    expect((await actionRow(db, stale.id)).status).toBe("failed");
    expect(received.filter((e) => e.type === "action.failed")).toEqual([
      {
        type: "action.failed",
        orgId: seeded.orgId,
        mailboxId: box.id,
        actionId: stale.id,
        memberId: seeded.ownerId,
        error: expect.stringContaining("UIDVALIDITY"),
        requestId: null,
      },
    ]);
  });
});

describe("what the app learns from other mail apps", () => {
  it("shows mail read or archived in Apple Mail within seconds, not at the next poll", async () => {
    const { box, orgId, ownerId } = await seedConnectable();
    await otherClient(box, (client) => client.mailboxCreate("Archive").then(() => {}));
    await startMailService();
    await connected(box.id);
    await deliver(box.address, "handled elsewhere");
    const [row] = await waitFor(async () => {
      const rows = await stored(db, box.id, "INBOX");
      return rows.length > 0 && rows;
    });
    const threadId = row?.threadId ?? "missing";
    await heard(() => received.length > 0);
    received = [];
    const changed = { type: "threads.changed", orgId, mailboxId: box.id, threadIds: [threadId] };
    const inOtherApp = (task: (client: ImapFlow) => Promise<unknown>) =>
      otherClient(box, async (client) => {
        const lock = await client.getMailboxLock("INBOX");
        try {
          await task(client);
        } finally {
          lock.release();
        }
      });

    await inOtherApp((client) => client.messageFlagsAdd("1:*", ["\\Seen"]));
    await heard(() => received.length > 0);
    expect(received).toEqual([changed]);
    const [state] = await db
      .select({ read: schema.threadState.read })
      .from(schema.threadState)
      .where(eq(schema.threadState.memberId, ownerId));
    expect(state?.read).toBe(true);

    received = [];
    await inOtherApp((client) => client.messageMove("1:*", "Archive"));
    await heard(() => received.length > 0);
    expect(received).toEqual([changed]);
    const [thread] = await db
      .select({ archived: schema.threads.archived })
      .from(schema.threads)
      .where(eq(schema.threads.id, threadId));
    expect(thread?.archived).toBe(true);
  });
});

describe("a Google account", () => {
  it("logs in with XOAUTH2 on IMAP and SMTP, and waits for the OAuth client when it is missing", async () => {
    const seeded = await seedMailbox(db);
    const { box } = seeded;
    await setCredentials(
      db,
      box.id,
      await sealCredentials(keyring, box.id, {
        oauth: "google",
        user: box.user,
        refreshToken: "never-used-while-the-access-token-is-valid",
        accessToken: `ya29.e2e-${randomUUID()}`,
        accessTokenExpiresAt: Date.now() + 60 * 60_000,
        imap: box.imap,
        smtp: box.smtp,
      }),
    );

    await startMailService();
    await waitFor(async () => (await mailboxStatus(db, box.id)) === "error");
    await stopService();

    await startMailService({
      GOOGLE_CLIENT_ID: "e2e.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "e2e-secret",
    });
    await connected(box.id);
    await deliver(box.address, "over xoauth2");
    await waitFor(async () => (await stored(db, box.id, "INBOX")).length > 0);

    const recipient = mailbox();
    const send = await enqueue(db, seeded, {
      kind: "send",
      idempotencyKey: `xoauth2-send-${box.id}`,
      payload: {
        from: box.address,
        to: [recipient.address],
        subject: "sent with a token",
        text: "hi",
      },
    });
    const headers = await signRequest({
      secret,
      method: "POST",
      path: MAIL_PING_PATH,
      nonce: randomUUID(),
    });
    expect((await ping({ headers })).status).toBe(202);
    await waitFor(async () => (await actionRow(db, send.id)).status === "done", 10_000);
    const delivered = await otherClient(recipient, async (client) => {
      await client.mailboxOpen("INBOX");
      return (await client.search({ subject: "sent with a token" }, { uid: true })) || [];
    });
    expect(delivered).toHaveLength(1);
  });

  it("disconnects only for its owner: syncing stops, the mailbox and its mail are gone, a retry is fine", async () => {
    const seeded = await seedMailbox(db);
    const { box, orgId, ownerId } = seeded;
    await db
      .update(schema.mailboxes)
      .set({ provider: "gmail" })
      .where(eq(schema.mailboxes.id, box.id));
    await setCredentials(
      db,
      box.id,
      await sealCredentials(keyring, box.id, {
        oauth: "google",
        user: box.user,
        refreshToken: `1//e2e-${randomUUID()}`,
        accessToken: `ya29.e2e-${randomUUID()}`,
        accessTokenExpiresAt: Date.now() + 60 * 60_000,
        imap: box.imap,
        smtp: box.smtp,
      }),
    );
    const service = await startMailService({
      GOOGLE_CLIENT_ID: "e2e.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "e2e-secret",
    });
    await connected(box.id);
    await deliver(box.address, "before disconnecting");
    await waitFor(async () => (await stored(db, box.id, "INBOX")).length > 0);

    const disconnect = async (memberId: string) => {
      const body = JSON.stringify({ orgId, memberId, mailboxId: box.id });
      const headers = await signRequest({
        secret,
        method: "POST",
        path: GOOGLE_DISCONNECT_PATH,
        body,
        nonce: randomUUID(),
      });
      const response = await fetch(`${serviceUrl}${GOOGLE_DISCONNECT_PATH}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body,
      });
      return { status: response.status, json: (await response.json()) as unknown };
    };

    const teammate = await createMember(db, orgId, "teammate");
    expect((await disconnect(teammate.id)).status).toBe(404);
    expect(await mailboxStatus(db, box.id)).toBe("active");

    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
    expect(service.supervisor.has(box.id)).toBe(false);
    expect(await mailboxStatus(db, box.id)).toBeUndefined();
    expect(await messageRows(db, box.id)).toEqual([]);
    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
  });

  it("connects, syncs, and disconnects a Microsoft account over XOAUTH2", async () => {
    const seeded = await seedMailbox(db);
    const { box, orgId, ownerId } = seeded;
    await db
      .update(schema.mailboxes)
      .set({ provider: "microsoft" })
      .where(eq(schema.mailboxes.id, box.id));
    await setCredentials(
      db,
      box.id,
      await sealCredentials(keyring, box.id, {
        oauth: "microsoft",
        user: box.user,
        refreshToken: `0.e2e-${randomUUID()}`,
        accessToken: `eyJ.e2e-${randomUUID()}`,
        accessTokenExpiresAt: Date.now() + 60 * 60_000,
        imap: box.imap,
        smtp: box.smtp,
      }),
    );

    await startMailService();
    await waitFor(async () => (await mailboxStatus(db, box.id)) === "error");
    await stopService();

    const service = await startMailService({
      MICROSOFT_CLIENT_ID: "e2e-microsoft-client",
      MICROSOFT_CLIENT_SECRET: "e2e-microsoft-secret",
    });
    await connected(box.id);
    await deliver(box.address, "outlook xoauth2");
    await waitFor(async () => (await stored(db, box.id, "INBOX")).length > 0);

    const disconnect = async (memberId: string) => {
      const body = JSON.stringify({ orgId, memberId, mailboxId: box.id });
      const headers = await signRequest({
        secret,
        method: "POST",
        path: MICROSOFT_DISCONNECT_PATH,
        body,
        nonce: randomUUID(),
      });
      const response = await fetch(`${serviceUrl}${MICROSOFT_DISCONNECT_PATH}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body,
      });
      return { status: response.status, json: (await response.json()) as unknown };
    };

    const teammate = await createMember(db, orgId, "ms-teammate");
    expect((await disconnect(teammate.id)).status).toBe(404);
    expect(await mailboxStatus(db, box.id)).toBe("active");

    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
    expect(service.supervisor.has(box.id)).toBe(false);
    expect(await mailboxStatus(db, box.id)).toBeUndefined();
    expect(await messageRows(db, box.id)).toEqual([]);
    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
  });

  it("syncs and disconnects an iCloud account over password IMAP", async () => {
    const seeded = await seedMailbox(db);
    const { box, orgId, ownerId } = seeded;
    await db
      .update(schema.mailboxes)
      .set({ provider: "icloud" })
      .where(eq(schema.mailboxes.id, box.id));
    await setCredentials(
      db,
      box.id,
      await sealCredentials(keyring, box.id, {
        user: box.user,
        pass: box.auth.kind === "password" ? box.auth.pass : "",
        imap: box.imap,
        smtp: box.smtp,
      }),
    );

    const service = await startMailService();
    await connected(box.id);
    await deliver(box.address, "icloud imap");
    await waitFor(async () => (await stored(db, box.id, "INBOX")).length > 0);

    const disconnect = async (memberId: string) => {
      const body = JSON.stringify({ orgId, memberId, mailboxId: box.id });
      const headers = await signRequest({
        secret,
        method: "POST",
        path: ICLOUD_DISCONNECT_PATH,
        body,
        nonce: randomUUID(),
      });
      const response = await fetch(`${serviceUrl}${ICLOUD_DISCONNECT_PATH}`, {
        method: "POST",
        headers: { ...headers, "content-type": "application/json" },
        body,
      });
      return { status: response.status, json: (await response.json()) as unknown };
    };

    const teammate = await createMember(db, orgId, "ic-teammate");
    expect((await disconnect(teammate.id)).status).toBe(404);
    expect(await mailboxStatus(db, box.id)).toBe("active");

    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
    expect(service.supervisor.has(box.id)).toBe(false);
    expect(await mailboxStatus(db, box.id)).toBeUndefined();
    expect(await messageRows(db, box.id)).toEqual([]);
    expect(await disconnect(ownerId)).toEqual({ status: 200, json: { mailboxId: box.id } });
  });
});

describe("a Google account's first sync", () => {
  it("indexes the week before it was connected, and an ordinary mailbox still indexes everything", async () => {
    const day = 24 * 60 * 60_000;
    const seedWithHistory = async () => {
      const seeded = await seedConnectable();
      await otherClient(seeded.box, async (client) => {
        for (const [subject, age] of [
          ["a month old", 30],
          ["nine days old", 9],
          ["five days old", 5],
        ] as const) {
          const date = new Date(Date.now() - age * day);
          const raw = `From: a@outside.test\r\nTo: ${seeded.box.address}\r\nSubject: ${subject}\r\nMessage-ID: <${randomUUID()}@outside.test>\r\nDate: ${date.toUTCString()}\r\n\r\nhi\r\n`;
          await client.append("INBOX", raw, [], date);
        }
      });
      await deliver(seeded.box.address, "today");
      return seeded.box;
    };
    const google = await seedWithHistory();
    await db
      .update(schema.mailboxes)
      .set({ provider: "gmail" })
      .where(eq(schema.mailboxes.id, google.id));
    const ordinary = await seedWithHistory();

    await startMailService();
    await connected(google.id);
    await connected(ordinary.id);

    const subjects = async (mailboxId: string) =>
      (await stored(db, mailboxId, "INBOX")).map((m) => m.subject);
    expect(await subjects(google.id)).toEqual(["five days old", "today"]);
    expect(await subjects(ordinary.id)).toHaveLength(4);
  });
});

describe("a Google account's read state is Done", () => {
  it("makes mail read in Gmail Done, reopens it when marked unread there, and marks read what Wok marks done", async () => {
    const seeded = await seedConnectable();
    const { box, ownerId } = seeded;
    await startMailService();
    await connected(box.id);
    await deliver(box.address, "read before Wok followed Gmail");
    const [row] = await waitFor(async () => {
      const rows = await stored(db, box.id, "INBOX");
      return rows.length > 0 && rows;
    });
    if (!row) throw new Error("not synced");
    const state = async () => {
      const [found] = await db
        .select({ read: schema.threadState.read, doneThrough: schema.threadState.doneThrough })
        .from(schema.threadState)
        .where(
          and(
            eq(schema.threadState.threadId, row.threadId),
            eq(schema.threadState.memberId, ownerId),
          ),
        );
      return found;
    };
    const inGmail = (task: (client: ImapFlow) => Promise<unknown>) =>
      otherClient(box, async (client) => {
        const lock = await client.getMailboxLock("INBOX");
        try {
          return await task(client);
        } finally {
          lock.release();
        }
      });

    await inGmail((client) => client.messageFlagsAdd("1:*", ["\\Seen"]));
    await waitFor(async () => (await state())?.read === true, 5_000);
    expect((await state())?.doneThrough).toBeNull();

    await stopService();
    await db
      .update(schema.mailboxes)
      .set({ provider: "gmail" })
      .where(eq(schema.mailboxes.id, box.id));
    await startMailService();
    await connected(box.id);
    await waitFor(async () => (await state())?.doneThrough != null, 5_000);

    received = [];
    await inGmail((client) => client.messageFlagsRemove("1:*", ["\\Seen"]));
    await waitFor(async () => (await state())?.doneThrough === null, 5_000);
    expect(await state()).toEqual({ read: false, doneThrough: null });
    await heard(() => received.some((e) => e.type === "threads.changed"));

    const position = await db
      .select({ uidvalidity: schema.mailboxFolders.uidvalidity })
      .from(schema.mailboxFolders)
      .where(eq(schema.mailboxFolders.mailboxId, box.id));
    const target = {
      folder: "INBOX",
      uidValidity: String(position[0]?.uidvalidity),
      uids: [row.uid],
    };
    const run = async (name: string, payload: typeof target & { done?: true }) => {
      const action = await enqueue(db, seeded, {
        kind: "mark_read",
        idempotencyKey: `${name}-${box.id}`,
        payload,
      });
      const valid = await signRequest({
        secret,
        method: "POST",
        path: MAIL_PING_PATH,
        nonce: randomUUID(),
      });
      expect((await ping({ headers: valid })).status).toBe(202);
      await waitFor(async () => (await actionRow(db, action.id)).status === "done", 10_000);
    };
    const flags = () =>
      inGmail(async (client) => {
        const found = [];
        for await (const message of client.fetch("1:*", { flags: true })) found.push(message);
        return found.map((message) => [...(message.flags ?? [])]);
      });

    await run("gmail-opened", target);
    expect(await flags()).toEqual([[]]);
    expect((await state())?.doneThrough).toBeNull();

    await run("gmail-done", { ...target, done: true });
    await waitFor(async () => (await state())?.doneThrough != null, 10_000);
    expect(await flags()).toEqual([["\\Seen"]]);
  });
});

describe("a mailbox finds its home", () => {
  async function personalMailbox(address: string) {
    const seeded = await seedMailbox(db, { address });
    const { box } = seeded;
    await setCredentials(
      db,
      box.id,
      await sealCredentials(keyring, box.id, {
        user: box.user,
        pass: GREENMAIL_PASSWORD,
        imap: box.imap,
        smtp: box.smtp,
      }),
    );
    const [owner] = await db
      .select({ userId: schema.members.userId })
      .from(schema.members)
      .where(eq(schema.members.id, seeded.ownerId));
    await db.insert(schema.personalSpaces).values({ orgId: seeded.orgId, userId: owner!.userId });
    return { ...seeded, userId: owner!.userId };
  }

  it("moves a member's mailbox into the company that locks its domain, state and all", async () => {
    const domain = `home-${randomUUID().slice(0, 8)}.omni.test`;
    const ana = await personalMailbox(`ana@${domain}`);
    const bea = await personalMailbox(`bea@${domain}`);
    const running = await startMailService();
    await connected(ana.box.id);
    await deliver(ana.box.address, "before the claim");
    await waitFor(async () => (await stored(db, ana.box.id, "INBOX")).length > 0);
    const [oldThread] = await db
      .select({ id: schema.threads.id, lastMessageAt: schema.threads.lastMessageAt })
      .from(schema.threads)
      .where(eq(schema.threads.mailboxId, ana.box.id));
    await db
      .insert(schema.threadState)
      .values({
        orgId: ana.orgId,
        threadId: oldThread!.id,
        memberId: ana.ownerId,
        read: true,
        doneThrough: oldThread!.lastMessageAt,
      })
      .onConflictDoUpdate({
        target: [schema.threadState.threadId, schema.threadState.memberId],
        set: { read: true, doneThrough: oldThread!.lastMessageAt },
      });

    const company = await createOrg(db, `acme-${randomUUID().slice(0, 8)}`);
    const [member] = await db
      .insert(schema.members)
      .values({
        id: randomUUID(),
        organizationId: company.id,
        userId: ana.userId,
        role: "member",
        createdAt: new Date(),
      })
      .returning();
    await db.insert(schema.mailDomains).values({ orgId: company.id, domain, provider: "imap" });
    await running.reconcileMailboxes();

    const [moved] = await mailboxesOf(db, company.id);
    expect(moved).toMatchObject({ address: ana.box.address, kind: "personal" });
    expect((await accessRows(db, moved!.id)).map((row) => [row.memberId, row.role])).toEqual([
      [member!.id, "owner"],
    ]);
    expect(await mailboxStatus(db, ana.box.id)).toBe("active");
    await connected(moved!.id);
    await waitFor(async () => (await stored(db, moved!.id, "INBOX")).length > 0);

    await running.reconcileMailboxes();
    expect(await mailboxStatus(db, ana.box.id)).toBeUndefined();
    expect(await messageRows(db, ana.box.id)).toEqual([]);
    expect(running.supervisor.has(ana.box.id)).toBe(false);
    const carried = await db
      .select({ read: schema.threadState.read, done: schema.threadState.doneThrough })
      .from(schema.threadState)
      .innerJoin(schema.threads, eq(schema.threads.id, schema.threadState.threadId))
      .where(
        and(eq(schema.threads.mailboxId, moved!.id), eq(schema.threadState.memberId, member!.id)),
      );
    expect(carried).toEqual([{ read: true, done: oldThread!.lastMessageAt }]);

    await running.reconcileMailboxes();
    expect(await mailboxesOf(db, company.id)).toHaveLength(1);
    expect((await mailboxesOf(db, bea.orgId)).map((row) => row.id)).toEqual([bea.box.id]);
  });

  it("waits while a draft is unsent, and never takes over a shared inbox at the same address", async () => {
    const domain = `wait-${randomUUID().slice(0, 8)}.omni.test`;
    const cara = await personalMailbox(`cara@${domain}`);
    const team = await personalMailbox(`team@${domain}`);
    const running = await startMailService();
    await connected(cara.box.id);

    const company = await createOrg(db, `wait-${randomUUID().slice(0, 8)}`);
    const join = async (userId: string) => {
      const [member] = await db
        .insert(schema.members)
        .values({
          id: randomUUID(),
          organizationId: company.id,
          userId,
          role: "member",
          createdAt: new Date(),
        })
        .returning();
      return member!;
    };
    await join(cara.userId);
    const teamMember = await join(team.userId);
    const [shared] = await db
      .insert(schema.mailboxes)
      .values({ orgId: company.id, address: team.box.address, kind: "shared", credentialsEnc: "x" })
      .returning();
    await db
      .insert(schema.mailboxAccess)
      .values({ orgId: company.id, mailboxId: shared!.id, memberId: teamMember.id, role: "owner" });
    const [draft] = await db
      .insert(schema.drafts)
      .values({ orgId: cara.orgId, mailboxId: cara.box.id, kind: "new", subject: "not sent yet" })
      .returning();
    await db.insert(schema.mailDomains).values({ orgId: company.id, domain, provider: "imap" });

    await running.reconcileMailboxes();
    expect(await mailboxStatus(db, cara.box.id)).toBe("active");
    expect(
      await db.select().from(schema.drafts).where(eq(schema.drafts.id, draft!.id)),
    ).toHaveLength(1);
    expect((await mailboxesOf(db, team.orgId)).map((row) => row.id)).toEqual([team.box.id]);
    expect(
      (await mailboxesOf(db, company.id)).map((row) => [row.address, row.kind, row.credentialsEnc]),
    ).toEqual([[team.box.address, "shared", "x"]]);

    await db.delete(schema.drafts).where(eq(schema.drafts.id, draft!.id));
    await running.reconcileMailboxes();
    const copy = (await mailboxesOf(db, company.id)).find(
      (row) => row.address === cara.box.address,
    );
    await connected(copy!.id);
    await running.reconcileMailboxes();
    expect(await mailboxStatus(db, cara.box.id)).toBeUndefined();
    expect((await mailboxesOf(db, company.id)).map((row) => row.address).sort()).toEqual(
      [cara.box.address, team.box.address].sort(),
    );
  });

  it("retries a mailbox connection after cooldown when it gives up", async () => {
    const { box } = await seedConnectable();
    const running = await startMailService({ MAILBOX_RETRY_COOLDOWN_MS: "200" });
    await connected(box.id);

    const first = running.supervisor.connection(box.id);
    expect(first).toBeDefined();
    first!.emit("gave_up");

    await waitFor(async () => (await mailboxStatus(db, box.id)) === "error");
    await waitFor(async () => {
      const current = running.supervisor.connection(box.id);
      return Boolean(current && current !== first && current.connected);
    }, 5_000);
    await waitFor(async () => (await mailboxStatus(db, box.id)) === "active");
  });

  it("reports a login it can't read once, not at every reconcile, and connects once it is replaced", async () => {
    const seeded = await seedMailbox(db);
    const { box } = seeded;
    const reports = () => unreadable.filter((id) => id === box.id).length;
    const running = await startMailService();
    expect(await mailboxStatus(db, box.id)).toBe("error");
    await running.reconcileMailboxes();
    await running.reconcileMailboxes();
    expect(reports()).toBe(1);

    await setCredentials(db, box.id, "still-not-an-envelope");
    await running.reconcileMailboxes();
    expect(reports()).toBe(2);

    const { user, imap, smtp } = box;
    const login = { user, pass: GREENMAIL_PASSWORD, imap, smtp };
    await setCredentials(db, box.id, await sealCredentials(keyring, box.id, login));
    await running.reconcileMailboxes();
    await connected(box.id);
    expect(reports()).toBe(2);
  });
});
