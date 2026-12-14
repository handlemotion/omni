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

async function api(cookie: string, method: string, path: string, json?: unknown) {
  const response = await fetch(new URL(`/api${path}`, worker.url), {
    method,
    headers: {
      cookie,
      "content-type": "application/json",
      "idempotency-key": `thread-filters-${keys++}`,
    },
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  const text = await response.text();
  return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : text };
}

async function ids(cookie: string, query: string) {
  const { status, body } = await api(cookie, "GET", `/threads?${query}`);
  expect(status).toBe(200);
  return (body.threads as { id: string }[]).map((thread) => thread.id).toSorted();
}

async function workspace(slug: string) {
  const { db } = database;
  const org = await createOrg(db, slug);
  await createMailbox(db, org.id, SYSTEM_MAIL_FROM);
  const shared = await createMailbox(db, org.id, `hello@${slug}.test`, "shared");
  const personal = await createMailbox(db, org.id, `ana@${slug}.test`, "personal");
  const ana = await createMember(db, org.id, `ana@${slug}.test`);
  await grant(db, org.id, shared.id, ana.id);
  await grant(db, org.id, personal.id, ana.id);
  const mail = async (box: typeof shared, uid: number, fromAddress: string, sentAt: string) =>
    (
      await seedMessage(db, box, {
        subject: `From ${fromAddress}`,
        fromAddress,
        fromName: fromAddress.split("@")[0] ?? "",
        uid,
        sentAt: new Date(sentAt),
      })
    ).threadId;
  const invoice = await mail(shared, 1, "billing@vendor.test", "2026-11-01T09:00:00Z");
  const lunch = await mail(shared, 2, "friend@else.test", "2026-11-02T09:00:00Z");
  const news = await mail(personal, 3, "news@letter.test", "2026-11-03T09:00:00Z");
  return {
    invoice,
    lunch,
    news,
    shared,
    personal,
    cookie: await signIn(worker, db, `ana@${slug}.test`),
  };
}

test("a list narrows on the server by senders, mailboxes, dates and unread, and the filters combine", async () => {
  const { cookie, invoice, lunch, news, shared, personal } = await workspace("filters-list");
  expect(await ids(cookie, "view=all")).toEqual([invoice, lunch, news].toSorted());

  expect(await ids(cookie, "view=all&senders=billing@vendor.test")).toEqual([invoice]);
  expect(await ids(cookie, "view=all&senders=BILLING@vendor.test,news@letter.test")).toEqual(
    [invoice, news].toSorted(),
  );
  expect(await ids(cookie, `view=all&mailboxIds=${personal.id}`)).toEqual([news]);
  expect(await ids(cookie, `view=all&mailboxIds=${shared.id}`)).toEqual(
    [invoice, lunch].toSorted(),
  );

  expect(await ids(cookie, "view=all&after=2026-11-02")).toEqual([lunch, news].toSorted());
  expect(await ids(cookie, "view=all&until=2026-11-02")).toEqual([invoice, lunch].toSorted());
  expect(await ids(cookie, "view=all&after=2026-11-02&until=2026-11-02")).toEqual([lunch]);

  expect(await ids(cookie, `view=all&mailboxIds=${shared.id}&after=2026-11-02`)).toEqual([lunch]);

  expect((await api(cookie, "PATCH", `/threads/${lunch}/state`, { read: true })).status).toBe(200);
  expect(await ids(cookie, "view=all&unread=true")).toEqual([invoice, news].toSorted());
});

test("Mark all as read marks what the filter lists and nothing else, and a retry queues no second flag write", async () => {
  const { cookie, invoice, lunch, news, shared, personal } = await workspace("filters-read-all");
  const readAll = (query: string, key: string) =>
    fetch(new URL(`/api/threads/read?${query}`, worker.url), {
      method: "POST",
      headers: { cookie, "idempotency-key": key },
    }).then(async (r) => ({ status: r.status, body: await r.json() }));

  const shared1 = await readAll(
    `view=all&mailboxIds=${shared.id}&senders=billing@vendor.test`,
    "read-all-1",
  );
  expect(shared1).toEqual({ status: 200, body: { threadIds: [invoice], more: false } });
  expect(await ids(cookie, "view=all&unread=true")).toEqual([lunch, news].toSorted());

  const flags = () =>
    database.db
      .select({ kind: schema.mailActions.kind })
      .from(schema.mailActions)
      .where(eq(schema.mailActions.mailboxId, personal.id));
  const all = await readAll("view=all", "read-all-2");
  expect(all.body.threadIds.toSorted()).toEqual([lunch, news].toSorted());
  expect(await ids(cookie, "view=all&unread=true")).toEqual([]);
  expect(await flags()).toEqual([{ kind: "mark_read" }]);

  await api(cookie, "PATCH", `/threads/${news}/state`, { read: false });
  expect((await readAll("view=all", "read-all-2")).body.threadIds).toEqual([news]);
  expect((await flags()).filter((a) => a.kind === "mark_read")).toHaveLength(1);
});

test("any of several labels lists a thread once, and labels are the member's own", async () => {
  const { cookie, invoice, lunch, news } = await workspace("filters-labels");
  const label = async (name: string) =>
    (await api(cookie, "POST", "/labels", { name })).body.label.id as string;
  const billing = await label("Billing");
  const friends = await label("Friends");
  await api(cookie, "PUT", `/threads/${invoice}/labels/${billing}`);
  await api(cookie, "PUT", `/threads/${invoice}/labels/${friends}`);
  await api(cookie, "PUT", `/threads/${lunch}/labels/${friends}`);

  expect(await ids(cookie, `view=all&labels=${billing}`)).toEqual([invoice]);
  expect(await ids(cookie, `view=all&labels=${billing},${friends}`)).toEqual(
    [invoice, lunch].toSorted(),
  );
  expect(await ids(cookie, `view=all&labels=${friends}&senders=friend@else.test`)).toEqual([lunch]);
  expect(await ids(cookie, `view=all&labels=needs_reply,${billing}`)).toEqual([invoice]);
  expect(await ids(cookie, "view=all")).toContain(news);
});

test("sender search lists who wrote to the member, by name or address, and no one else's", async () => {
  const { cookie } = await workspace("filters-senders");
  const found = async (query: string, as = cookie) => {
    const { status, body } = await api(as, "GET", `/threads/senders${query}`);
    expect(status).toBe(200);
    return (body.senders as { address: string }[]).map((sender) => sender.address).toSorted();
  };
  expect(await found("")).toEqual(["billing@vendor.test", "friend@else.test", "news@letter.test"]);
  expect(await found("?q=vend")).toEqual(["billing@vendor.test"]);
  expect(await found("?q=FRIEND")).toEqual(["friend@else.test"]);
  expect(await found("?q=%25")).toEqual([]);

  const other = await workspace("filters-senders-other");
  expect(await found("?q=vendor", other.cookie)).toEqual(["billing@vendor.test"]);
  const { db } = database;
  const org = await createOrg(db, "filters-stranger");
  const eve = await createMember(db, org.id, "eve@filters-stranger.test");
  await createMailbox(db, org.id, "eve@filters-stranger.test", "personal").then((box) =>
    grant(db, org.id, box.id, eve.id),
  );
  expect(await found("", await signIn(worker, db, "eve@filters-stranger.test"))).toEqual([]);
});
