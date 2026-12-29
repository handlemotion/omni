import { createOrgWithOwner } from "@omni/db";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createTestDatabase,
  grant,
  seedMessage,
  signInWithPersonalSpace,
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

test("Mail's compose key works in Mail only, and ⌘K offers it there only", async () => {
  const email = "ana@keys.test";
  const org = await createOrgWithOwner(db, { name: "Acme", slug: "keys", ownerEmail: email });
  const box = await createMailbox(db, org.orgId, email, "personal");
  await grant(db, org.orgId, box.id, org.memberId);

  const origin = String(worker.url);
  const cookie = await signInWithPersonalSpace({ url: new URL(origin) }, db, email);
  const context = await browser.newContext();
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  const composer = page.getByRole("dialog", { name: "New email" });
  const menu = page.getByRole("dialog", { name: "Search and commands" });
  const composeCommand = menu.getByRole("option", { name: /Compose/ });

  for (const path of ["/keys/settings/people", "/keys/settings/profile"]) {
    await page.goto(new URL(path, origin).toString());
    await page.getByRole("main").waitFor();
    await page.keyboard.press("c");
    await page.keyboard.press("Control+k");
    await menu.waitFor();
    expect(await composer.isVisible()).toBe(false);
    expect(await composeCommand.count()).toBe(0);
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
  }

  await page.goto(new URL("/keys/mail/sent", origin).toString());
  await page.getByRole("main").waitFor();
  await page.keyboard.press("g");
  await page.keyboard.press("i");
  await page.waitForURL(/\/mail\/inbox$/);
  await page.keyboard.press("Control+k");
  await composeCommand.waitFor();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await page.keyboard.press("c");
  await composer.waitFor();
  await context.close();
});

test("ArrowDown, ArrowUp, j and k step through open emails after clicking a row or a reader button", async () => {
  const email = "sam@arrows.test";
  const org = await createOrgWithOwner(db, { name: "Arrows", slug: "arrows", ownerEmail: email });
  const box = await createMailbox(db, org.orgId, email, "personal");
  await grant(db, org.orgId, box.id, org.memberId);

  const first = await seedMessage(db, box, {
    subject: "First thread",
    fromAddress: "a@arrows.test",
    text: "One",
    uid: 1,
    sentAt: new Date(Date.now() - 10_000),
  });
  const second = await seedMessage(db, box, {
    subject: "Second thread",
    fromAddress: "b@arrows.test",
    text: "Two",
    uid: 2,
    sentAt: new Date(Date.now() - 20_000),
  });
  const third = await seedMessage(db, box, {
    subject: "Third thread",
    fromAddress: "c@arrows.test",
    text: "Three",
    uid: 3,
    sentAt: new Date(Date.now() - 30_000),
  });

  const origin = String(worker.url);
  const cookie = await signInWithPersonalSpace({ url: new URL(origin) }, db, email);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL("/arrows/mail/inbox", origin).toString());
  const rows = page.locator("[data-key]");
  await rows.first().waitFor();

  await rows.nth(0).click();
  await page.getByRole("region", { name: "Conversation" }).waitFor();
  await expect.poll(() => page.url()).toContain(first.threadId);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => page.url()).toContain(second.threadId);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => page.url()).toContain(third.threadId);
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => page.url()).toContain(second.threadId);
  await page.keyboard.press("ArrowUp");
  await expect.poll(() => page.url()).toContain(first.threadId);

  await page.keyboard.press("j");
  await expect.poll(() => page.url()).toContain(second.threadId);
  await page.keyboard.press("j");
  await expect.poll(() => page.url()).toContain(third.threadId);
  await page.keyboard.press("k");
  await expect.poll(() => page.url()).toContain(second.threadId);

  await page.getByRole("button", { name: "Show details" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => page.url()).toContain(third.threadId);

  await page.keyboard.press("Escape");
  await page.waitForURL(/\/mail\/inbox$/);
  await rows.nth(0).focus();
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(() =>
      page.evaluate(() => document.activeElement?.closest("[data-key]")?.getAttribute("data-key")),
    )
    .toBe(second.threadId);
  expect(page.url()).toMatch(/\/mail\/inbox$/);
  await context.close();
});

test("the date stays on top of a scrolled list, also once an email opens beside it", async () => {
  const email = "kim@dates.test";
  const org = await createOrgWithOwner(db, { name: "Dates", slug: "dates", ownerEmail: email });
  const box = await createMailbox(db, org.orgId, email, "personal");
  await grant(db, org.orgId, box.id, org.memberId);
  const lastYear = new Date().getFullYear() - 1;
  for (let uid = 1; uid <= 40; uid++) {
    await seedMessage(db, box, {
      subject: `Thread ${uid}`,
      fromAddress: "a@dates.test",
      text: "Hello.",
      uid,
      sentAt: new Date(lastYear, 2, 10, 12, 60 - uid),
    });
  }

  const origin = String(worker.url);
  const cookie = await signInWithPersonalSpace({ url: new URL(origin) }, db, email);
  const context = await browser.newContext();
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL("/dates/mail/inbox", origin).toString());
  await page.getByRole("row", { name: "Thread 1", exact: false }).first().waitFor();
  const date = page.locator("[data-slot=grid-list-header]:visible");
  const list = page.getByRole("grid");
  const top = async () => (await date.boundingBox())?.y;
  await expect.poll(top).toBeDefined();
  const start = await top();

  await list.evaluate(
    (el) =>
      new Promise((done) => {
        el.addEventListener("scrollend", done, { once: true });
        el.scrollTo(0, 400);
      }),
  );
  await expect.poll(top).toBe(start);
  await expect
    .poll(() => list.evaluate((el) => getComputedStyle(el.firstElementChild ?? el).pointerEvents))
    .toBe("auto");
  await page.getByRole("row", { name: /Thread 15/ }).click();
  await page.waitForURL(/\/mail\/inbox\/.+/);
  await expect.poll(top).toBe(start);
  await context.close();
});
