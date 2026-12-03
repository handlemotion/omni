import { randomUUID } from "node:crypto";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BILLING_SECRETS, MONTHLY_PRICE } from "./stripe-events.ts";
import {
  createMember,
  createOrg,
  createTestDatabase,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  SYSTEM_MAIL_FROM,
  createMailbox,
} from "./support.ts";

const source = (path: string) => import(/* @vite-ignore */ new URL(path, import.meta.url).href);
const { app } = (await source("../src/app.ts")) as {
  app: { routes: { method: string; path: string }[] };
};
const { allowedWhileReadOnly } = (await source("../src/billing.ts")) as {
  allowedWhileReadOnly: (path: string) => boolean;
};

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

const DESKTOP_SYNC_ROUTES = "/api/storage/sync/";

function writeRoutes() {
  const seen = new Set<string>();
  return app.routes
    .filter((r) => !["GET", "HEAD", "ALL"].includes(r.method) && r.path.startsWith("/api/"))
    .filter((r) => !r.path.startsWith(DESKTOP_SYNC_ROUTES))
    .filter((r) => !seen.has(`${r.method} ${r.path}`) && seen.add(`${r.method} ${r.path}`))
    .map((r) => ({
      method: r.method,
      pattern: r.path,
      path: r.path.replace(/:\w+(\{[^}]*\})?/g, randomUUID()).replace(/\*$/, "x"),
    }));
}

test("every write route is gated for an unpaid workspace unless the allowlist names it", async () => {
  const { db } = database;
  const org = await createOrg(db, "unpaid");
  const email = `owner-${randomUUID().slice(0, 8)}@omni.test`;
  const owner = await createMember(db, org.id, email);
  await db.update(schema.members).set({ role: "owner" }).where(eq(schema.members.id, owner.id));
  const cookie = await signIn(worker, db, email);

  const routes = writeRoutes();
  expect(routes.length).toBeGreaterThan(10);
  const answers = [];
  for (const route of routes) {
    const response = await fetch(new URL(route.path, worker.url), {
      method: route.method,
      headers: { cookie, "content-type": "application/json", "idempotency-key": randomUUID() },
      body: "{not json",
    });
    await response.body?.cancel();
    answers.push({
      route: `${route.method} ${route.pattern}`,
      allowed: allowedWhileReadOnly(route.path),
      gated: response.status === 402,
    });
  }
  expect(answers.filter((a) => a.allowed === a.gated)).toEqual([]);
  expect(answers).toContainEqual({
    route: "POST /api/threads/:id/archive",
    allowed: false,
    gated: true,
  });
  expect(answers).toContainEqual({
    route: "POST /api/calendar/tasks",
    allowed: false,
    gated: true,
  });
  expect(answers).toContainEqual({
    route: "POST /api/workspace/invitations/:id/resend",
    allowed: true,
    gated: false,
  });
  expect(answers).toContainEqual({
    route: "POST /api/billing/portal",
    allowed: true,
    gated: false,
  });
});
