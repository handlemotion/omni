import { randomUUID } from "node:crypto";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BILLING_SECRETS, MONTHLY_PRICE } from "./stripe-events.ts";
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
  worker = await startWorker({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    vars: {
      STRIPE_PRICE_MONTHLY: MONTHLY_PRICE,
      BILLING_TRIAL_DAYS: "14",
    },
    secrets: BILLING_SECRETS,
  });
  const system = await createOrg(database.db, "system");
  await createMailbox(database.db, system.id, SYSTEM_MAIL_FROM);
}, 60_000);

afterAll(async () => {
  await worker?.server.close();
  await mailService?.close();
  await database?.teardown();
});

test("Free workspaces can write mail, while custom domains and team invitations answer 402", async () => {
  const { db } = database;
  const org = await createOrg(db, "free-org");
  const email = `owner-${randomUUID().slice(0, 8)}@omni.test`;
  const owner = await createMember(db, org.id, email);
  await db.update(schema.members).set({ role: "owner" }).where(eq(schema.members.id, owner.id));
  const mailbox = await createMailbox(db, org.id, `me-${randomUUID().slice(0, 8)}@gmail.test`);
  await grant(db, org.id, mailbox.id, owner.id);
  const { threadId } = await seedMessage(db, mailbox, {
    subject: "Welcome",
    fromAddress: "ana@client.example",
    uid: 1,
  });
  const cookie = await signIn(worker, db, email);
  const post = (path: string, body: unknown) =>
    fetch(new URL(path, worker.url), {
      method: "POST",
      headers: { cookie, "content-type": "application/json", "idempotency-key": randomUUID() },
      body: JSON.stringify(body),
    });

  expect((await post(`/api/threads/${threadId}/archive`, { archived: true })).status).toBe(200);
  expect((await post("/api/onboarding/domains", { domain: "acme.example" })).status).toBe(402);
  expect(
    (await post("/api/workspace/invitations", { email: "teammate@elsewhere.test" })).status,
  ).toBe(402);
});
