import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createOrgWithOwner, schema } from "@omni/db";
import { and, eq } from "drizzle-orm";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  grant,
  seedMessage,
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
    vars: { BETTER_AUTH_URL: `http://127.0.0.1:${port}` },
  });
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

async function inbox(slug: string) {
  const system = await createOrg(db, `${slug}-system`);
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const own = await createMailbox(db, acme.orgId, email, "personal");
  const support = await createMailbox(db, acme.orgId, `support@${slug}.test`);
  await grant(db, acme.orgId, own.id, acme.memberId);
  await grant(db, acme.orgId, support.id, acme.memberId);
  await seedMessage(db, own, {
    subject: "Quarterly numbers",
    fromAddress: "x@y.test",
    text: "Here are the numbers.",
    uid: 1,
  });

  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  context = await browser.newContext();
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL("/inbox", origin).toString());
  await page.getByRole("row", { name: /Quarterly numbers/ }).waitFor();
  return { page, own, memberId: acme.memberId };
}

const toasts = (page: import("playwright-core").Page) => page.locator("[data-slot=toast]");

async function markRead(page: import("playwright-core").Page) {
  const row = page.getByRole("row", { name: /Quarterly numbers/ });
  await row.click({ button: "right" });
  await page
    .getByRole("menu", { name: "Thread actions" })
    .getByRole("menuitem", { name: "Mark read" })
    .click();
  return row;
}

test("Move to trash in an open email's header moves that email alone, not the checked ones, and opens the next", async () => {
  const { page, own } = await inbox("header-trash");
  for (const [uid, subject] of [
    [2, "Venue options"],
    [3, "Signed contract"],
  ] as const) {
    await seedMessage(db, own, { subject, fromAddress: "x@y.test", text: "Hello.", uid });
  }
  await page.reload();
  const row = (name: RegExp) => page.getByRole("row", { name });
  await row(/Signed contract/).waitFor();
  const open = page.getByRole("region", { name: "Conversation" });
  await row(/Quarterly numbers/).focus();
  await page.keyboard.press("x");
  await row(/Venue options/).focus();
  await page.keyboard.press("x");
  await page.getByText("2 selected").waitFor();
  await page.keyboard.press("o");
  await open.getByRole("heading", { name: "Venue options" }).waitFor();

  const saved = page.waitForResponse((r) => r.request().method() === "POST" && r.ok());
  await open.getByRole("button", { name: "Move to trash" }).click();
  await saved;
  await expect
    .poll(() => open.getByRole("heading", { level: 2 }).textContent())
    .not.toBe("Venue options");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await row(/Quarterly numbers/).waitFor();
  expect(await row(/Venue options/).count()).toBe(0);
});

test("a Mark read the server refuses says what failed and what to do, and the row is not shown read", async () => {
  const { page, own, memberId } = await inbox("read-refused");
  await db
    .delete(schema.mailboxAccess)
    .where(
      and(eq(schema.mailboxAccess.mailboxId, own.id), eq(schema.mailboxAccess.memberId, memberId)),
    );

  await markRead(page);
  const notice = toasts(page).filter({ hasText: "Couldn't mark as read." });
  await notice.waitFor();
  expect(await notice.innerText()).toContain(
    "Couldn't mark as read. That email is no longer here.",
  );
  await page.getByRole("row", { name: /Quarterly numbers/ }).waitFor({ state: "detached" });
});

test("Shift+U marks every unread row read in one request, and they stay read after a reload", async () => {
  const { page, own } = await inbox("read-all");
  await seedMessage(db, own, {
    subject: "Webhook delivery issues",
    fromAddress: "a@b.test",
    text: "x",
    uid: 2,
  });
  await page.reload();
  await page.getByRole("row", { name: /Webhook delivery issues/ }).waitFor();
  expect(await page.getByLabel("Unread").count()).toBe(2);

  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET") requests.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  const saved = page.waitForResponse((r) => r.url().includes("/api/threads/read") && r.ok());
  await page.keyboard.press("Shift+U");
  await (await saved).finished();
  expect(requests).toEqual(["POST /api/threads/read"]);
  await page.getByLabel("Unread").first().waitFor({ state: "detached" });

  await page.reload();
  await page.getByRole("row", { name: /Webhook delivery issues/ }).waitFor();
  expect(await page.getByLabel("Unread").count()).toBe(0);
});

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
