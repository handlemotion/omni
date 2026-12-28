import { createOrgWithOwner } from "@omni/db";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createTestDatabase,
  grant,
  seedMessage,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  type TestDb,
} from "../../worker/e2e/support.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorker>>;
let browser: Browser;

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  mailService = await startMailServiceEndpoint();
  worker = await startWorker({ databaseUrl: database.url, mailServiceUrl: mailService.url });
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
});

afterAll(async () => {
  await browser?.close();
  await worker?.server.close();
  await mailService?.close();
  await database?.teardown();
});

test("⌘K opens the command menu anywhere, finds a thread and marks it unread, which keeps it in the Inbox", async () => {
  const email = "ana@menu.test";
  const org = await createOrgWithOwner(db, { name: "Acme", slug: "menu", ownerEmail: email });
  const box = await createMailbox(db, org.orgId, email, "personal");
  await grant(db, org.orgId, box.id, org.memberId);
  await seedMessage(db, box, {
    subject: "Quarterly freight rates",
    fromAddress: "luis@carrier.test",
    uid: 1,
    text: "The new rates are attached.",
  });

  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  const context = await browser.newContext({ deviceScaleFactor: 2 });
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  const menu = page.getByRole("dialog", { name: "Search and commands" });

  await page.goto(new URL("/menu/mail/sent", origin).toString());
  await page.getByRole("main").waitFor();
  await page.keyboard.press("Control+k");
  await menu.waitFor();
  await page.keyboard.press("Control+k");
  await menu.waitFor({ state: "hidden" });

  await page.keyboard.press("Control+k");
  await page.keyboard.type("archive");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/mail\/archive$/);
  await menu.waitFor({ state: "hidden" });
  await page.keyboard.press("Control+k");
  await menu.getByRole("radio", { name: "Settings" }).click();
  await page.keyboard.type("passkey");
  await menu.getByRole("option", { name: "Security" }).click();
  await page.waitForURL(/\/settings\/security$/);

  await page.goto(new URL("/menu/mail/inbox", origin).toString());
  const row = page.getByText("Quarterly freight rates").first();
  await row.waitFor();
  await page.keyboard.press("Control+k");
  await menu.getByRole("radio", { name: "Mail" }).click();
  await menu.getByRole("option", { name: /Quarterly freight rates/ }).waitFor();
  await page.keyboard.type("freight");
  await expect.poll(() => menu.getByRole("combobox").inputValue()).toBe("freight");
  await menu.getByRole("option", { name: /Quarterly freight rates/ }).click();
  await page.waitForURL(/\/mail\/inbox\/.+/);

  await page.keyboard.press("Control+k");
  await page.keyboard.type("mark read or unread");
  const unread = page.waitForResponse(
    (res) =>
      res.request().method() === "PATCH" &&
      /\/threads\/[^/]+\/state$/.test(res.url()) &&
      res.request().postDataJSON()?.read === false,
  );
  await page.keyboard.press("Enter");
  await menu.waitFor({ state: "hidden" });
  await unread;
  await page.goto(new URL("/menu/mail/inbox", origin).toString());
  await page
    .getByRole("row", { name: /Quarterly freight rates/ })
    .getByLabel("Unread")
    .waitFor();

  await page.keyboard.press("Control+k");
  await page.keyboard.type("freight");
  await menu.getByRole("option", { name: "Search all mail for “freight”" }).click();
  await page.waitForURL((url) => url.pathname === "/menu/mail/search");
  expect(new URL(page.url()).searchParams.get("q")).toBe("freight");

  const field = page.getByRole("searchbox", { name: "Search mail" });
  await page.goto(new URL("/menu/mail/inbox", origin).toString());
  await row.waitFor();
  await page.keyboard.press("/");
  await page.keyboard.type("rates");
  await page.keyboard.press("Enter");
  await page.waitForURL((url) => url.searchParams.get("q") === "rates");
  await menu.waitFor({ state: "hidden" });
  await page.getByRole("row", { name: /Quarterly freight rates/ }).waitFor();
  await expect.poll(() => field.inputValue()).toBe("rates");
  await context.close();
});
