import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { advanceOrgSetup, schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import { BILLING_SECRETS, PLAN_PRICES } from "../../worker/e2e/stripe-events.ts";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  grant,
  signIn,
  startMailServiceEndpoint,
  startWorkerWithNetwork,
  SYSTEM_MAIL_FROM,
  type TestDb,
} from "../../worker/e2e/support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let browser: Browser;
let context: BrowserContext | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  mailService = await startMailServiceEndpoint();
  const port = await freePort();
  worker = await startWorkerWithNetwork({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    port,
    vars: {
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      ...PLAN_PRICES,
      BILLING_TRIAL_DAYS: "7",
    },
    secrets: BILLING_SECRETS,
  });
  const system = await createOrg(db, "system");
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
});

afterAll(async () => {
  await browser?.close();
  await worker?.close();
  await mailService?.close();
  await database?.teardown();
});

afterEach(async () => {
  await context?.close();
  context = undefined;
});

async function signedIn(email: string, path: string) {
  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL(path, origin).toString());
  return page;
}

async function seedPaidOrg(email: string, name: string, slug: string) {
  const org = await createOrg(db, slug);
  await db.update(schema.organizations).set({ name }).where(eq(schema.organizations.id, org.id));
  await advanceOrgSetup(db, org.id, "complete");
  const member = await createMember(db, org.id, email);
  const mailbox = await createMailbox(db, org.id, `inbox@${slug}.example`);
  await grant(db, org.id, mailbox.id, member.id);
  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 86_400_000);
  await db.insert(schema.subscriptions).values({
    id: randomUUID(),
    orgId: org.id,
    plan: "team",
    status: "active",
    billingInterval: "month",
    periodStart: now,
    periodEnd,
    cancelAtPeriodEnd: false,
    stripeCustomerId: `cus_${slug}`,
    stripeSubscriptionId: `sub_${slug}`,
  });
  return org;
}

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { name }).waitFor();

const workspaceSwitcher = (page: Page, name: string) =>
  page.getByRole("button", { name: new RegExp(`Switch workspace, currently ${name}`) });

test("returning to an existing paid org and restarting onboarding keeps the unpaid workspace on the Plan step", async () => {
  const email = `founder-${Date.now()}@acme.example`;
  await seedPaidOrg(email, "Paid Org", `paid-org-${Date.now()}`);

  const page = await signedIn(email, "/");
  await workspaceSwitcher(page, "Paid Org").waitFor();

  await workspaceSwitcher(page, "Paid Org").click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  await heading(page, "Welcome to Wok");

  await page.getByLabel("Workspace name").fill("Unpaid Org");
  await page.getByRole("button", { name: "Continue" }).click();
  await heading(page, /Start your free trial|Choose your plan/);

  await page.getByRole("button", { name: /^Account,/ }).click();
  await page.getByRole("menuitem", { name: "Back to Paid Org" }).click();
  await workspaceSwitcher(page, "Paid Org").waitFor();

  await workspaceSwitcher(page, "Paid Org").click();
  await page.getByRole("menuitem", { name: "Unpaid Org" }).click();
  await heading(page, /Start your free trial|Choose your plan/);
  expect(await page.getByRole("heading", { name: "Your company's domain" }).count()).toBe(0);

  await page.getByRole("button", { name: /^Account,/ }).click();
  await page.getByRole("menuitem", { name: "Back to Paid Org" }).click();
  await workspaceSwitcher(page, "Paid Org").waitFor();

  await workspaceSwitcher(page, "Paid Org").click();
  await page.getByRole("menuitem", { name: "New workspace" }).click();
  await heading(page, "Welcome to Wok");
});

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}
