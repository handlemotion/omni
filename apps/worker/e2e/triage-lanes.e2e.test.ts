import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { isDeepStrictEqual } from "node:util";
import { serve } from "@hono/node-server";
import type { MailEventsBody } from "@omni/contracts";
import { parseKeyring } from "@omni/crypto";
import { schema } from "@omni/db";
import {
  createLogger,
  loadConfig,
  sealCredentials,
  startService,
  type MailService,
} from "@omni/mail";
import { AwsClient } from "aws4fetch";
import { and, eq } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { createTransport } from "nodemailer";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  HMAC_SECRET,
  postMailEvents,
  signIn,
  startWorker,
  SYSTEM_MAIL_FROM,
  waitForEvents,
  waitFor,
} from "./support.ts";

const fixtures = new URL("../../../fixtures/", import.meta.url);
const greenmail = {
  host: process.env.GREENMAIL_HOST ?? "localhost",
  imapPort: Number(process.env.GREENMAIL_IMAP_PORT ?? 3143),
  smtpPort: Number(process.env.GREENMAIL_SMTP_PORT ?? 3025),
};
const FIXTURE_READER = "sam@example.com";
const keyringText = `k1:${randomBytes(32).toString("base64")}`;
const keyring = parseKeyring(keyringText);

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let gemini: Awaited<ReturnType<typeof startGeminiReplay>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
let mail: { service: MailService; http: ReturnType<typeof serve> };

async function startGeminiReplay() {
  const dir = new URL("triage/recordings/", fixtures);
  const recordings = readdirSync(dir).map((file) => ({
    id: file.replace(/\.json$/, ""),
    ...(JSON.parse(readFileSync(new URL(file, dir), "utf8")) as {
      request: unknown;
      response: unknown;
    }),
  }));
  const hits: string[] = [];
  const unmatched: unknown[] = [];
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString() || "null");
    const found =
      req.url === "/v1beta/decisions" &&
      req.headers["x-goog-api-key"] === "recorded" &&
      recordings.find((r) => isDeepStrictEqual(r.request, body));
    if (!found) {
      unmatched.push(body);
      res.writeHead(500).end("no recording for this request");
      return;
    }
    hits.push(found.id);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(found.response));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    hits,
    unmatched,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function freePort() {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function createTestBucket() {
  const options = {
    endpoint: process.env.S3_ENDPOINT ?? "http://localhost:7070",
    bucket: `omni-e2e-${randomUUID().slice(0, 8)}`,
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "omni-local",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "omni-local-secret",
    region: process.env.S3_REGION ?? "auto",
  };
  const response = await new AwsClient({ ...options, service: "s3" }).fetch(
    `${options.endpoint}/${options.bucket}`,
    {
      method: "PUT",
      body: `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${options.region}</LocationConstraint></CreateBucketConfiguration>`,
    },
  );
  if (!response.ok) throw new Error(`create bucket failed: ${response.status}`);
  return options;
}

beforeAll(async () => {
  database = await createTestDatabase();
  gemini = await startGeminiReplay();
  const mailPort = await freePort();
  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: `http://127.0.0.1:${mailPort}`,
    vars: { GEMINI_API_URL: gemini.url },
    secrets: { GEMINI_API_KEY: "recorded" },
  });
  const bucket = await createTestBucket();
  const service = await startService(
    loadConfig({
      DATABASE_URL: database.url,
      MAIL_CREDENTIALS_KEY: keyringText,
      MAIL_SERVICE_HMAC_SECRET: HMAC_SECRET,
      WORKER_URL: String(worker.url),
      S3_ENDPOINT: bucket.endpoint,
      S3_BUCKET: bucket.bucket,
      S3_ACCESS_KEY_ID: bucket.accessKeyId,
      S3_SECRET_ACCESS_KEY: bucket.secretAccessKey,
      S3_REGION: bucket.region,
      SYNC_INTERVAL_MS: "500",
      OUTBOX_INTERVAL_MS: String(60 * 60_000),
      MAILBOX_CONCURRENCY: "2",
    }),
    createLogger("error"),
  );
  const http = serve({ fetch: service.app.fetch, port: mailPort, hostname: "127.0.0.1" });
  mail = { service, http };

  const system = await createOrg(database.db, "system");
  const systemBox = await createMailbox(database.db, system.id, SYSTEM_MAIL_FROM);
  await database.db
    .update(schema.mailboxes)
    .set({ status: "disabled" })
    .where(eq(schema.mailboxes.id, systemBox.id));
}, 60_000);

afterAll(async () => {
  await new Promise((resolve) => (mail?.http ? mail.http.close(resolve) : resolve(undefined)));
  await mail?.service.stop();
  await worker?.server.close();
  await gemini?.close();
  await database?.teardown();
});

async function setUpReader() {
  const { db } = database;
  const address = `reader-${randomUUID().slice(0, 8)}@omni.test`;
  const imap = { host: greenmail.host, port: greenmail.imapPort, secure: false };
  await withImap(address, (client) => client.mailboxCreate("Sent").then(() => undefined));

  const org = await createOrg(db, "studio");
  const member = await createMember(db, org.id, address);
  const id = randomUUID();
  await db.insert(schema.mailboxes).values({
    id,
    orgId: org.id,
    address,
    kind: "personal",
    credentialsEnc: await sealCredentials(keyring, id, {
      user: address,
      pass: "unused",
      imap,
      smtp: { host: greenmail.host, port: greenmail.smtpPort, secure: false },
    }),
  });
  await grant(db, org.id, id, member.id);
  await mail.service.reconcileMailboxes();
  await waitFor(
    async () => {
      const [row] = await db
        .select({ status: schema.mailboxes.status })
        .from(schema.mailboxes)
        .where(eq(schema.mailboxes.id, id));
      return row?.status === "active";
    },
    20_000,
    { intervalMs: 100, detail: replayDetail },
  );
  return { address, mailboxId: id, orgId: org.id, cookie: await signIn(worker, db, address) };
}

async function withImap<T>(user: string, task: (client: ImapFlow) => Promise<T>) {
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

function eml(name: string, reader: string) {
  return readFileSync(new URL(`eml/${name}`, fixtures), "utf8").replaceAll(FIXTURE_READER, reader);
}

function header(raw: string, name: string) {
  return raw.match(new RegExp(`^${name}: *(.+)$`, "mi"))?.[1]?.trim() ?? "";
}

async function smtp(raw: string, from: string, to: string) {
  const transport = createTransport({
    host: greenmail.host,
    port: greenmail.smtpPort,
    secure: false,
  });
  try {
    await transport.sendMail({ envelope: { from, to: [to] }, raw });
  } finally {
    transport.close();
  }
}

async function arrives(name: string, reader: { address: string }) {
  const raw = eml(name, reader.address);
  await smtp(raw, "lucia@northwind.example", reader.address);
  return header(raw, "Message-ID");
}

async function readerSends(name: string, reader: { address: string }) {
  const raw = eml(name, reader.address);
  await smtp(raw, reader.address, "lucia@northwind.example");
  await withImap(reader.address, (client) => client.append("Sent", raw, ["\\Seen"]));
  return header(raw, "Message-ID");
}

const replayDetail = () =>
  gemini.unmatched.length
    ? `Gemini requests with no recording: ${JSON.stringify(gemini.unmatched).slice(0, 2_000)}`
    : "";

async function triagedOn(mailboxId: string, messageIdHeader: string) {
  const { db } = database;
  return waitFor(
    async () => {
      const [message] = await db
        .select({ id: schema.messages.id, threadId: schema.messages.threadId })
        .from(schema.messages)
        .where(
          and(
            eq(schema.messages.mailboxId, mailboxId),
            eq(schema.messages.messageIdHeader, messageIdHeader),
          ),
        );
      if (!message) return false;
      const [thread] = await db
        .select()
        .from(schema.threads)
        .where(eq(schema.threads.id, message.threadId));
      return thread?.triageMessageId === message.id && { ...thread, messageId: message.id };
    },
    20_000,
    { intervalMs: 100, detail: replayDetail },
  );
}

const LANES = ["needs_reply", "waiting_on_them"] as const;

async function lanesOf(reader: { cookie: string; mailboxId: string }, threadId: string) {
  const found: string[] = [];
  for (const lane of LANES) {
    const response = await fetch(
      new URL(`/api/threads?mailboxId=${reader.mailboxId}&lane=${lane}`, worker.url),
      { headers: { cookie: reader.cookie } },
    );
    expect(response.status).toBe(200);
    const { threads } = (await response.json()) as { threads: { id: string }[] };
    if (threads.some((t) => t.id === threadId)) found.push(lane);
  }
  return found;
}

test("a thread moves between Needs reply and Awaiting reply as each side writes, and out when the reader closes it", async () => {
  const reader = await setUpReader();

  const first = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-request.eml", reader),
  );
  expect(first).toMatchObject({ triage: "needs_reply", triageSource: "ai" });
  expect(await lanesOf(reader, first.id)).toEqual(["needs_reply"]);

  const second = await triagedOn(
    reader.mailboxId,
    await readerSends("triage-reader-question.eml", reader),
  );
  expect(second.id).toBe(first.id);
  expect(await lanesOf(reader, first.id)).toEqual(["waiting_on_them"]);

  await triagedOn(reader.mailboxId, await arrives("triage-inbound-answer-asks.eml", reader));
  expect(await lanesOf(reader, first.id)).toEqual(["needs_reply"]);

  const closed = await triagedOn(
    reader.mailboxId,
    await readerSends("triage-reader-thanks.eml", reader),
  );
  expect(closed).toMatchObject({ triage: null, triageSource: "ai" });
  expect(await lanesOf(reader, first.id)).toEqual([]);

  expect(gemini.unmatched).toEqual([]);
  expect(gemini.hits.filter((id) => id.startsWith("kickoff-"))).toEqual([
    "kickoff-1",
    "kickoff-2",
    "kickoff-3",
    "kickoff-4",
  ]);
});

test("an FYI and an automated receipt are triaged into no lane", async () => {
  const reader = await setUpReader();
  for (const fixture of ["triage-inbound-fyi.eml", "triage-automated-receipt.eml"]) {
    const thread = await triagedOn(reader.mailboxId, await arrives(fixture, reader));
    expect(thread).toMatchObject({ triage: null, triageSource: "ai" });
    const done = await waitFor(
      async () => {
        const [row] = await database.db
          .select({ summaryMessageId: schema.threads.summaryMessageId })
          .from(schema.threads)
          .where(eq(schema.threads.id, thread.id));
        return row?.summaryMessageId === thread.messageId;
      },
      20_000,
      { intervalMs: 100, detail: replayDetail },
    );
    expect(done).toBe(true);
    expect(await lanesOf(reader, thread.id)).toEqual([]);
  }
});

test("a redelivered job costs no model call and keeps a person's re-sort; the next message re-triages", async () => {
  const { db } = database;
  const reader = await setUpReader();
  const thread = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-request.eml", reader),
  );
  const calls = gemini.hits.length;

  await db
    .update(schema.threads)
    .set({ triage: "waiting_on_them", triageSource: "person" })
    .where(eq(schema.threads.id, thread.id));

  const event: MailEventsBody = {
    events: [
      {
        type: "message.created",
        folderRole: "inbox",
        orgId: reader.orgId,
        mailboxId: reader.mailboxId,
        threadId: thread.id,
        messageId: thread.messageId,
      },
    ],
  };
  const forThread = (e: Record<string, unknown>) =>
    e.event === "ai.job" && e.threadId === thread.id;
  const before = (await waitForEvents(worker, forThread)).length;
  expect((await postMailEvents(worker, event)).status).toBe(202);
  const [redelivered] = (await waitForEvents(worker, forThread, before + 1)).slice(before);
  expect(redelivered?.outcome).toBe("done_already");
  expect(gemini.hits.length).toBe(calls);
  expect(await lanesOf(reader, thread.id)).toEqual(["waiting_on_them"]);

  await triagedOn(reader.mailboxId, await readerSends("triage-reader-question.eml", reader));
  const [after] = await db.select().from(schema.threads).where(eq(schema.threads.id, thread.id));
  expect(after).toMatchObject({ triage: "waiting_on_them", triageSource: "ai" });
  expect(await lanesOf(reader, thread.id)).toEqual(["waiting_on_them"]);
});

test("high-confidence campaign outreach is moved to spam and archived out of Inbox", async () => {
  const { db } = database;
  const reader = await setUpReader();
  const thread = await triagedOn(
    reader.mailboxId,
    await arrives("triage-campaign-check-in.eml", reader),
  );
  expect(thread).toMatchObject({ triage: null, triageSource: "ai", archived: true });
  expect(await lanesOf(reader, thread.id)).toEqual([]);
  const actions = await db
    .select({ kind: schema.mailActions.kind, memberId: schema.mailActions.memberId })
    .from(schema.mailActions)
    .where(eq(schema.mailActions.mailboxId, reader.mailboxId));
  expect(actions).toContainEqual({ kind: "spam", memberId: null });
});

async function api(reader: { cookie: string }, method: string, path: string, json?: unknown) {
  const response = await fetch(new URL(`/api${path}`, worker.url), {
    method,
    headers: {
      cookie: reader.cookie,
      "content-type": "application/json",
      "idempotency-key": randomUUID(),
    },
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  expect(response.ok).toBe(true);
  return (await response.json()) as { label: { id: string }; labels: string[] };
}

async function labelsOn(threadId: string) {
  const rows = await database.db
    .select({ name: schema.labels.name })
    .from(schema.threadLabels)
    .innerJoin(schema.labels, eq(schema.labels.id, schema.threadLabels.labelId))
    .where(eq(schema.threadLabels.threadId, threadId));
  return rows.map((row) => row.name);
}

test("mail gets the reader's own label that fits, and one they take off stays off", async () => {
  const { db } = database;
  const reader = await setUpReader();
  const northwind = await api(reader, "POST", "/labels", { name: "Northwind" });
  await api(reader, "POST", "/labels", { name: "Travel" });

  const thread = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-request.eml", reader),
  );
  expect(await labelsOn(thread.id)).toEqual(["Northwind"]);

  await api(reader, "DELETE", `/threads/${thread.id}/labels/${northwind.label.id}`);
  await db
    .update(schema.threads)
    .set({ triageMessageId: null, summaryMessageId: null })
    .where(eq(schema.threads.id, thread.id));
  await postMailEvents(worker, {
    events: [
      {
        type: "message.created",
        folderRole: "inbox",
        orgId: reader.orgId,
        mailboxId: reader.mailboxId,
        threadId: thread.id,
        messageId: thread.messageId,
      },
    ],
  });
  await waitFor(async () => gemini.hits.includes("label-taken-off-1"), 20_000, {
    intervalMs: 100,
    detail: replayDetail,
  });
  await waitFor(
    async () => {
      const [row] = await db.select().from(schema.threads).where(eq(schema.threads.id, thread.id));
      return row?.triageMessageId === thread.messageId;
    },
    20_000,
    { intervalMs: 100 },
  );
  expect(await labelsOn(thread.id)).toEqual([]);
});

test("a colleague's question needs a reply, and a reply from an alias takes it out", async () => {
  const { db } = database;
  const reader = await setUpReader();
  const colleague = await createMailbox(db, reader.orgId, "lucia@northwind.example", "personal");
  await db
    .update(schema.mailboxes)
    .set({ status: "disabled" })
    .where(eq(schema.mailboxes.id, colleague.id));
  const thread = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-request.eml", reader),
  );
  expect(await lanesOf(reader, thread.id)).toEqual(["needs_reply"]);

  const raw = eml("triage-reader-question.eml", reader.address).replace(
    /^From:.*$/m,
    "From: Sam Rivera <sam@alias.example>",
  );
  await withImap(reader.address, (client) => client.append("Sent", raw, ["\\Seen"]));
  await triagedOn(reader.mailboxId, header(raw, "Message-ID"));
  expect(await lanesOf(reader, thread.id)).toEqual(["waiting_on_them"]);
});

const DAILY_CRON = "47 3 * * *";
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

async function backdate(thread: { id: string; messageId: string }, days: number) {
  const { db } = database;
  const at = daysAgo(days);
  await db
    .update(schema.messages)
    .set({ sentAt: at })
    .where(eq(schema.messages.id, thread.messageId));
  await db
    .update(schema.threads)
    .set({ lastMessageAt: at, triageCheckedAt: at })
    .where(eq(schema.threads.id, thread.id));
}

test("the daily re-check keeps what is still open and clears what is over, stale or answered", async () => {
  const { db } = database;
  const [reader, other, sorter] = [await setUpReader(), await setUpReader(), await setUpReader()];
  const open = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-request.eml", reader),
  );
  const over = await triagedOn(
    reader.mailboxId,
    await arrives("triage-inbound-dinner.eml", reader),
  );
  const stale = await triagedOn(other.mailboxId, await arrives("triage-inbound-dinner.eml", other));
  const byHand = await triagedOn(
    sorter.mailboxId,
    await arrives("triage-inbound-dinner.eml", sorter),
  );
  expect(await lanesOf(reader, over.id)).toEqual(["needs_reply"]);
  await backdate(open, 5);
  await backdate(over, 5);
  await backdate(stale, 31);
  await backdate(byHand, 31);
  await db
    .update(schema.threads)
    .set({ triageSource: "person" })
    .where(eq(schema.threads.id, byHand.id));
  const calls = gemini.hits.length;

  expect((await worker.server.getWorker().scheduled({ cron: DAILY_CRON })).outcome).toBe("ok");
  for (const thread of [open, over, stale]) {
    await waitFor(
      async () => {
        const [row] = await db
          .select({ at: schema.threads.triageCheckedAt })
          .from(schema.threads)
          .where(eq(schema.threads.id, thread.id));
        return row?.at && row.at > daysAgo(1);
      },
      20_000,
      { intervalMs: 100, detail: replayDetail },
    );
  }

  expect(await lanesOf(reader, open.id)).toEqual(["needs_reply"]);
  expect(await lanesOf(reader, over.id)).toEqual([]);
  expect(await lanesOf(other, stale.id)).toEqual([]);
  expect(await lanesOf(sorter, byHand.id)).toEqual(["needs_reply"]);
  expect(gemini.hits.slice(calls).toSorted()).toEqual(["event-over-1", "still-open-1"]);
});
