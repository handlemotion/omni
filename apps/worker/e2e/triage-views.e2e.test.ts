import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  seedMessage,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  SYSTEM_MAIL_FROM,
} from "./support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorker>>;

beforeAll(async () => {
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint();
  worker = await startWorker({ databaseUrl: database.url, mailServiceUrl: mailService.url });
});

afterAll(async () => {
  await worker?.server.close();
  await mailService?.close();
  await database?.teardown();
});

let keys = 0;

function api(path: string, cookie: string, init: RequestInit = {}) {
  return fetch(new URL(`/api${path}`, worker.url), {
    ...init,
    headers: {
      cookie,
      "content-type": "application/json",
      "idempotency-key": `triage-views-${keys++}`,
      ...init.headers,
    },
  });
}

type Row = { id: string; done: boolean; later: boolean };

async function view(cookie: string, name: string) {
  const response = await api(`/threads?view=${name}`, cookie);
  expect(response.status).toBe(200);
  return ((await response.json()) as { threads: Row[] }).threads.map((t) => t.id);
}

async function counts(cookie: string) {
  const body = (await (await api("/counts", cookie)).json()) as {
    counts: { inbox: number; later: number }[];
  };
  return body.counts.map(({ inbox, later }) => ({ inbox, later }));
}

async function action(cookie: string, method: string, path: string, json?: unknown) {
  const response = await api(path, cookie, {
    method,
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  return { status: response.status, body: (await response.json()) as { state: Row } };
}

async function sharedInbox(slug: string) {
  const { db } = database;
  const org = await createOrg(db, slug);
  await createMailbox(db, org.id, SYSTEM_MAIL_FROM);
  const box = await createMailbox(db, org.id, `hello@${slug}.test`, "shared");
  const ana = await createMember(db, org.id, `ana@${slug}.test`);
  const bea = await createMember(db, org.id, `bea@${slug}.test`);
  await grant(db, org.id, box.id, ana.id);
  await grant(db, org.id, box.id, bea.id);
  const sentAt = new Date("2026-11-01T09:00:00Z");
  const seeded = await seedMessage(db, box, {
    subject: "Quote",
    fromAddress: "luis@client.test",
    uid: 1,
    sentAt,
  });
  return {
    box,
    sentAt,
    threadId: seeded.threadId,
    ana: await signIn(worker, db, `ana@${slug}.test`),
    bea: await signIn(worker, db, `bea@${slug}.test`),
    anaId: ana.id,
  };
}

test("a thread an older app marked done or moved to Later stays in the Inbox and its counts", async () => {
  const { threadId, sentAt, ana, bea } = await sharedInbox("legacy-done");
  const done = await action(ana, "POST", `/threads/${threadId}/done`, {
    through: sentAt.toISOString(),
  });
  expect(done).toMatchObject({ status: 200, body: { state: { done: true } } });
  expect(await view(ana, "inbox")).toEqual([threadId]);
  expect(await counts(ana)).toEqual([{ inbox: 1, later: 0 }]);

  const later = await action(ana, "POST", `/threads/${threadId}/later`);
  expect(later).toMatchObject({ status: 200, body: { state: { later: true } } });
  expect(await view(ana, "inbox")).toEqual([threadId]);
  expect(await view(bea, "inbox")).toEqual([threadId]);
  expect(await counts(ana)).toEqual([{ inbox: 1, later: 1 }]);
  const [thread] = await database.db
    .select({ archived: schema.threads.archived })
    .from(schema.threads)
    .where(eq(schema.threads.id, threadId));
  expect(thread?.archived).toBe(false);
});

test("triage actions need an idempotency key and a thread the member can see", async () => {
  const { threadId, sentAt } = await sharedInbox("guard");
  const { db } = database;
  const org = await createOrg(db, "outsider");
  const eve = await createMember(db, org.id, "eve@outsider.test");
  await createMailbox(db, org.id, "eve@outsider.test", "personal").then((box) =>
    grant(db, org.id, box.id, eve.id),
  );
  const outsider = await signIn(worker, db, "eve@outsider.test");

  for (const [method, path, json] of [
    ["POST", `/threads/${threadId}/done`, { through: sentAt.toISOString() }],
    ["DELETE", `/threads/${threadId}/done`, undefined],
    ["POST", `/threads/${threadId}/later`, undefined],
    ["DELETE", `/threads/${threadId}/later`, undefined],
  ] as const) {
    expect((await action(outsider, method, path, json)).status).toBe(404);
    const unkeyed = await fetch(new URL(`/api${path}`, worker.url), {
      method,
      headers: { cookie: outsider, "content-type": "application/json" },
      ...(json ? { body: JSON.stringify(json) } : {}),
    });
    expect(unkeyed.status).toBe(400);
    expect(await unkeyed.json()).toEqual({
      error: expect.stringContaining("idempotency-key"),
      code: "BAD_REQUEST",
      category: "validation",
      retryable: false,
      param: "idempotency-key",
      details: {
        issues: [
          {
            path: ["idempotency-key"],
            code: "invalid_type",
            message: "Invalid input: expected string, received undefined",
          },
        ],
      },
      requestId: unkeyed.headers.get("x-request-id"),
    });
  }
  expect(await view(outsider, "all")).toEqual([]);
  expect(
    await db.select().from(schema.threadState).where(eq(schema.threadState.threadId, threadId)),
  ).toEqual([]);
});

test("on a Google account reading in Wok reaches Gmail's read, once per change, and never moves mail", async () => {
  const { db } = database;
  const org = await createOrg(db, "gmail-read");
  await createMailbox(db, org.id, SYSTEM_MAIL_FROM);
  const box = await createMailbox(db, org.id, "ana@gmail-read.test", "personal");
  await db
    .update(schema.mailboxes)
    .set({ provider: "gmail" })
    .where(eq(schema.mailboxes.id, box.id));
  const member = await createMember(db, org.id, "ana@gmail-read.test");
  await grant(db, org.id, box.id, member.id);
  const first = await seedMessage(db, box, {
    subject: "Quote",
    fromAddress: "luis@client.test",
    uid: 1,
    sentAt: new Date("2026-11-01T09:00:00Z"),
  });
  await seedMessage(db, box, {
    subject: "Re: Quote",
    fromAddress: "luis@client.test",
    uid: 2,
    threadId: first.threadId,
    sentAt: new Date("2026-11-02T09:00:00Z"),
  });
  const ana = await signIn(worker, db, "ana@gmail-read.test");
  const queued = () =>
    db
      .select({ kind: schema.mailActions.kind, payload: schema.mailActions.payload })
      .from(schema.mailActions)
      .where(eq(schema.mailActions.mailboxId, box.id))
      .orderBy(schema.mailActions.createdAt);
  const mark = (read: boolean, key: string) =>
    api(`/threads/${first.threadId}/state`, ana, {
      method: "PATCH",
      headers: { "idempotency-key": key },
      body: JSON.stringify({ read }),
    });

  expect((await mark(true, "gmail-read-1")).status).toBe(200);
  expect((await mark(true, "gmail-read-1")).status).toBe(200);
  expect(await queued()).toMatchObject([
    { kind: "mark_read", payload: { folder: "INBOX", uids: [1, 2], done: true } },
  ]);

  expect((await mark(false, "gmail-read-2")).status).toBe(200);
  expect(await queued()).toMatchObject([
    { kind: "mark_read", payload: { done: true } },
    { kind: "mark_unread", payload: { folder: "INBOX", uids: [1, 2], done: true } },
  ]);
  expect(await view(ana, "inbox")).toEqual([first.threadId]);
});
