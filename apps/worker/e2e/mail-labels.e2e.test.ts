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
      "idempotency-key": `mail-labels-${keys++}`,
    },
    ...(json ? { body: JSON.stringify(json) } : {}),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Body) : null,
  };
}

type Label = {
  id: string;
  name: string;
  description?: string | null;
  color: string;
  parentId: string | null;
  kind: string;
};
type Row = { id: string; labels: string[]; lane: string | null };
type Body = { label?: Label; labels?: string[]; threads?: Row[]; queued?: boolean };

async function labels(cookie: string) {
  return ((await api(cookie, "GET", "/labels")).body as unknown as { labels: Label[] }).labels;
}

async function rows(cookie: string, query: string) {
  const { status, body } = await api(cookie, "GET", `/threads?${query}`);
  expect(status).toBe(200);
  return (body as unknown as { threads: Row[] }).threads;
}

async function sharedInbox(slug: string) {
  const { db } = database;
  const org = await createOrg(db, slug);
  await createMailbox(db, org.id, SYSTEM_MAIL_FROM);
  const box = await createMailbox(db, org.id, `hello@${slug}.test`, "shared");
  for (const name of ["ana", "bea"]) {
    const member = await createMember(db, org.id, `${name}@${slug}.test`);
    await grant(db, org.id, box.id, member.id);
  }
  const seeded = await seedMessage(db, box, {
    subject: "Invoice 42",
    fromAddress: "billing@vendor.test",
    uid: 1,
    sentAt: new Date("2026-11-01T09:00:00Z"),
  });
  const other = await seedMessage(db, box, {
    subject: "Lunch?",
    fromAddress: "friend@else.test",
    uid: 2,
    sentAt: new Date("2026-11-02T09:00:00Z"),
  });
  return {
    threadId: seeded.threadId,
    otherId: other.threadId,
    ana: await signIn(worker, db, `ana@${slug}.test`),
    bea: await signIn(worker, db, `bea@${slug}.test`),
  };
}

test("the AI labels come first, and making a label twice makes it once", async () => {
  const { ana } = await sharedInbox("labels-make");
  const made = await api(ana, "POST", "/labels", {
    name: "Billing",
    color: "green",
    icon: "receipt",
  });
  expect(made).toMatchObject({
    status: 201,
    body: { label: { name: "Billing", color: "green", icon: "receipt" } },
  });
  const again = await api(ana, "POST", "/labels", { name: "billing" });
  expect(again).toMatchObject({ status: 200, body: { label: made.body!.label } });

  expect(await labels(ana)).toEqual([
    { id: "needs_reply", name: "Needs reply", color: "red", parentId: null, kind: "ai" },
    { id: "waiting_on_them", name: "Awaiting reply", color: "blue", parentId: null, kind: "ai" },
    { ...(made.body!.label as Label), kind: "custom" },
  ]);
});

test("a label's icon changes on its own, and only to one of the set", async () => {
  const { ana } = await sharedInbox("labels-icon");
  const plain = (await api(ana, "POST", "/labels", { name: "Trips", color: "teal" })).body!.label!;
  expect(plain).toMatchObject({ icon: "tag" });
  await api(ana, "PATCH", `/labels/${plain.id}`, { icon: "plane" });
  expect((await api(ana, "PATCH", `/labels/${plain.id}`, { icon: "rocket" })).status).toBe(400);
  expect(await labels(ana)).toContainEqual({ ...plain, icon: "plane" });
});

test("a label on a thread is the member's own: it lists, filters and shows on rows for them alone", async () => {
  const { threadId, otherId, ana, bea } = await sharedInbox("labels-own");
  const billing = (await api(ana, "POST", "/labels", { name: "Billing" })).body!.label as Label;

  const on = await api(ana, "PUT", `/threads/${threadId}/labels/${billing.id}`);
  expect(on).toEqual({ status: 200, body: { labels: [billing.id] } });
  expect((await api(ana, "PUT", `/threads/${threadId}/labels/${billing.id}`)).body).toEqual({
    labels: [billing.id],
  });

  expect((await rows(ana, `label=${billing.id}`)).map((r) => r.id)).toEqual([threadId]);
  const inbox = await rows(ana, "view=inbox");
  expect(inbox.map((r) => [r.id, r.labels])).toEqual([
    [otherId, []],
    [threadId, [billing.id]],
  ]);

  expect((await rows(bea, "view=inbox")).every((r) => r.labels.length === 0)).toBe(true);
  expect(await rows(bea, `label=${billing.id}`)).toEqual([]);
  expect((await api(bea, "PUT", `/threads/${threadId}/labels/${billing.id}`)).status).toBe(404);
  expect((await api(bea, "DELETE", `/labels/${billing.id}`)).status).toBe(404);

  const off = await api(ana, "DELETE", `/threads/${threadId}/labels/${billing.id}`);
  expect(off).toEqual({ status: 200, body: { labels: [] } });
  expect(await rows(ana, `label=${billing.id}`)).toEqual([]);
});

test("a member cannot label a thread they cannot see", async () => {
  const { threadId } = await sharedInbox("labels-guard");
  const { db } = database;
  const org = await createOrg(db, "labels-outsider");
  const eve = await createMember(db, org.id, "eve@labels-outsider.test");
  await createMailbox(db, org.id, "eve@labels-outsider.test", "personal").then((box) =>
    grant(db, org.id, box.id, eve.id),
  );
  const outsider = await signIn(worker, db, "eve@labels-outsider.test");
  const mine = (await api(outsider, "POST", "/labels", { name: "Spy" })).body!.label as Label;
  expect((await api(outsider, "PUT", `/threads/${threadId}/labels/${mine.id}`)).status).toBe(404);
  expect(
    await db.select().from(schema.threadLabels).where(eq(schema.threadLabels.threadId, threadId)),
  ).toEqual([]);
});

test("labels nest one level, and deleting a parent takes its children off every thread but keeps the mail", async () => {
  const { threadId, ana } = await sharedInbox("labels-nest");
  const clients = (await api(ana, "POST", "/labels", { name: "Clients" })).body!.label as Label;
  const acme = (await api(ana, "POST", "/labels", { name: "Acme", parentId: clients.id })).body!
    .label as Label;
  expect(acme.parentId).toBe(clients.id);
  const deeper = await api(ana, "POST", "/labels", { name: "Deeper", parentId: acme.id });
  expect(deeper.status).toBe(409);
  expect((await api(ana, "PATCH", `/labels/${clients.id}`, { parentId: acme.id })).status).toBe(
    409,
  );

  const renamed = await api(ana, "PATCH", `/labels/${acme.id}`, { name: "Acme Inc", color: "red" });
  expect(renamed).toMatchObject({
    status: 200,
    body: { label: { name: "Acme Inc", color: "red" } },
  });

  await api(ana, "PUT", `/threads/${threadId}/labels/${acme.id}`);
  expect((await api(ana, "DELETE", `/labels/${clients.id}`)).status).toBe(204);
  expect((await labels(ana)).filter((l) => l.kind === "custom")).toEqual([]);
  expect((await rows(ana, "view=inbox")).find((r) => r.id === threadId)?.labels).toEqual([]);
});

test("a label stores optional criteria and exposes a member-scoped backfill endpoint", async () => {
  const { ana, bea } = await sharedInbox("labels-criteria");
  const made = await api(ana, "POST", "/labels", {
    name: "Billing",
    description: "Invoices and Stripe receipts",
  });
  expect(made).toMatchObject({
    status: 201,
    body: { label: { name: "Billing", description: "Invoices and Stripe receipts" } },
  });
  const id = made.body!.label!.id;

  const updated = await api(ana, "PATCH", `/labels/${id}`, { description: "  Vendor bills  " });
  expect(updated).toMatchObject({
    status: 200,
    body: { label: { description: "Vendor bills" } },
  });

  expect(await api(ana, "POST", `/labels/${id}/backfill`)).toEqual({
    status: 202,
    body: { queued: false },
  });
  expect((await api(bea, "POST", `/labels/${id}/backfill`)).status).toBe(404);
});
