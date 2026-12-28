import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createOrgWithOwner, schema } from "@omni/db";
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

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

const icon = async () => (await db.select().from(schema.labels))[0]?.icon;

async function inbox(slug: string, subjects: string[]) {
  const system = await createOrg(db, `${slug}-system`);
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const own = await createMailbox(db, acme.orgId, email, "personal");
  await grant(db, acme.orgId, own.id, acme.memberId);
  for (const [uid, subject] of subjects.entries()) {
    await seedMessage(db, own, { subject, fromAddress: "x@y.test", text: "Hello.", uid: uid + 1 });
  }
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
  for (const subject of subjects) await page.getByRole("row", { name: subject }).waitFor();
  return page;
}

test("a view made in the tabs goes on a row from its menu, shows as a pill, and filters the list", async () => {
  const page = await inbox("labels-web", ["Invoice 42", "Lunch plans"]);
  await page.getByRole("link", { name: /^Needs reply/ }).waitFor();
  await page.getByRole("link", { name: /^Awaiting reply/ }).waitFor();

  await page.getByRole("button", { name: "New view" }).click();
  const dialog = page.getByRole("dialog", { name: "New view" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Billing");
  await dialog.getByRole("radio", { name: "Receipt" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.waitFor({ state: "hidden" });
  const link = page.getByRole("link", { name: "Billing", exact: true });
  await link.waitFor();
  expect(await icon()).toBe("receipt");
  await link.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Icon" }).hover();
  await page.getByRole("menuitem", { name: "Ticket" }).click();
  await expect.poll(icon).toBe("ticket");

  const row = page.getByRole("row", { name: /Invoice 42/ });
  await row.click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Thread actions" });
  await menu.getByRole("menuitem", { name: "Views" }).hover();
  await page.getByRole("menuitem", { name: "Billing" }).click();
  await expect.poll(() => row.innerText()).toContain("Billing");
  expect(await page.getByRole("row", { name: /Lunch plans/ }).innerText()).not.toContain("Billing");

  await link.click();
  await page.waitForURL((url) => url.searchParams.has("label"));
  await page.getByRole("heading", { name: "Billing" }).waitFor();
  await expect.poll(() => page.getByRole("row", { name: /Lunch plans/ }).count()).toBe(0);
  await page.getByRole("row", { name: /Invoice 42/ }).waitFor();

  const billed = page.getByRole("row", { name: /Invoice 42/ });
  await billed.click({ position: { x: 180, y: 20 } });
  const reader = page.getByRole("region", { name: "Conversation" });
  await reader.waitFor();
  await billed.click({ button: "right", position: { x: 180, y: 20 } });
  await menu.getByRole("menuitem", { name: "Dismiss" }).click();
  await billed.waitFor({ state: "detached" });
  await reader.waitFor({ state: "detached" });
  await expect
    .poll(async () => (await db.select().from(schema.threadLabelDismissals)).length)
    .toBe(1);
  await page.keyboard.press("z");
  await billed.waitFor();
  await expect
    .poll(async () => (await db.select().from(schema.threadLabelDismissals)).length)
    .toBe(0);

  await link.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("button", { name: "Delete view" }).click();
  await link.waitFor({ state: "detached" });
});
