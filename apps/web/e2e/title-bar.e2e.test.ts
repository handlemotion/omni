import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createOrgWithOwner } from "@omni/db";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  grant,
  signIn,
  startMailServiceEndpoint,
  startWorkerWithNetwork,
  SYSTEM_MAIL_FROM,
  type TestDb,
} from "../../worker/e2e/support.ts";
import {
  asDesktopApp,
  newTab,
  openInNewTab,
  openNotifications,
  selectTab,
  showsNotifications,
  showsTab,
  tabNames,
} from "./tabs.ts";

const place = (url: URL | string) => `/${new URL(url).pathname.split("/").slice(2).join("/")}`;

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

async function openInbox(slug: string, as: "browser" | "desktop" = "browser") {
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const box = await createMailbox(db, acme.orgId, email, "personal");
  await grant(db, acme.orgId, box.id, acme.memberId);
  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (as === "desktop") await asDesktopApp(context);
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL(`/${slug}/mail/inbox`, origin).toString());
  await page.getByRole("navigation", { name: "Modules" }).waitFor();
  return page;
}

const SHOTS = process.env.SHELL_SHOTS;

const middle = (box: { y: number; height: number } | null) => {
  if (!box) throw new Error("not on screen");
  return box.y + box.height / 2;
};

test("in a browser there are no tabs: the card runs from the window's top, the title bar (workspace switcher and search, no back and forward) is level with the page's title, and Notifications open as a drawer from the sidebar's foot", async () => {
  const page = await openInbox("title-bar");
  expect(await page.getByRole("navigation", { name: "Tabs" }).count()).toBe(0);
  expect(await page.getByRole("button", { name: /^(Previous|Next) page$/ }).count()).toBe(0);
  const card = await page.locator('[data-slot="sidebar-inset"]').boundingBox();
  expect(card?.y).toBe(6);
  const switcher = page.getByRole("button", { name: /^Switch workspace, currently Acme/ });
  expect(await switcher.count()).toBe(1);
  const at = await switcher.boundingBox();
  if (!at) throw new Error("no workspace switcher");
  const title = await page.getByRole("heading", { name: "Inbox", exact: true }).boundingBox();
  expect(middle(at)).toBe(middle(title));
  expect(at.x).toBeLessThan(16);

  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("dialog", { name: "Search and commands" }).waitFor();
  await page.keyboard.press("Escape");

  const bell = await page.getByRole("button", { name: /^Notifications/ }).boundingBox();
  if (!bell) throw new Error("no notifications button");
  expect(bell.y).toBeGreaterThan(700);
  await openNotifications(page);
  expect(place(page.url())).toBe("/mail/inbox");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/notifications.png` });
  await page.keyboard.press("Escape");
  await page.locator("#notifications-panel[inert]").waitFor({ state: "attached" });

  await page.goto(page.url().replace(/\/mail\/inbox.*$/, "/notifications"));
  await page.waitForURL((url) => place(url) === "/mail/inbox");
  await showsNotifications(page);
});

test("in the desktop app + opens a new tab on the page in front, a tab's close shows only on hover, and Notifications leave the tabs as they were", async () => {
  const page = await openInbox("title-bar-desktop", "desktop");
  await showsTab(page, "Inbox");
  const front = page.locator("[data-tab]").first();
  const close = front.getByRole("button", { name: "Close Inbox" });
  await page.mouse.move(640, 600);
  await expect.poll(() => close.evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  await front.hover();
  await expect.poll(() => close.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  const plus = await page.getByRole("button", { name: "New tab", exact: true }).boundingBox();
  const face = await front.getByRole("link", { name: "Inbox" }).boundingBox();
  expect(plus?.height).toBe(28);
  expect(middle(plus)).toBe(middle(face));

  await newTab(page);
  expect(await tabNames(page)).toEqual(["Inbox", "Inbox"]);
  await page
    .getByRole("navigation", { name: "Tabs" })
    .getByRole("button", { name: "Close Inbox" })
    .last()
    .click();
  expect(await tabNames(page)).toEqual(["Inbox"]);
  await openInNewTab(page, "Drive");
  await page.waitForURL((url) => place(url).startsWith("/files"));
  await showsTab(page, "Drive");
  expect(await tabNames(page)).toEqual(["Inbox", "Drive"]);
  await page.goBack();
  await page.waitForURL((url) => place(url).startsWith("/mail/inbox"));
  await page.goForward();
  await page.waitForURL((url) => place(url).startsWith("/files"));
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/bar.png` });

  await selectTab(page, "Inbox");
  await page.waitForURL((url) => place(url).startsWith("/mail/inbox"));
  await openNotifications(page);
  expect(place(page.url())).toBe("/mail/inbox");
  await showsTab(page, "Inbox");
  expect(await tabNames(page)).toEqual(["Inbox", "Drive"]);
  await page.keyboard.press("Escape");

  await selectTab(page, "Drive");
  await page.waitForURL((url) => place(url).startsWith("/files"));
  await showsTab(page, "Drive");
  expect(await tabNames(page)).toEqual(["Inbox", "Drive"]);
});

test("the sidebar has no close toggle and resizes by the grip on its edge, which the page does not cover", async () => {
  const page = await openInbox("title-bar-grip");
  const sidebar = page.locator('[data-slot="sidebar"]').first();
  const width = async () => Math.round((await sidebar.boundingBox())?.width ?? 0);
  expect(await page.getByRole("button", { name: /^(Open|Close) sidebar$/ }).count()).toBe(0);
  const start = await width();
  const grip = page.getByRole("button", { name: "Resize sidebar" });
  const box = await grip.boundingBox();
  if (!box) throw new Error("no sidebar grip");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.getAttribute("aria-label"),
    at,
  );
  expect(hit).toBe("Resize sidebar");
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 60, at.y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(width).toBe(start + 60);
  await page.reload();
  await page.getByRole("navigation", { name: "Modules" }).waitFor();
  await expect.poll(width).toBe(start + 60);
});

test("on a phone, where the title bar is hidden, the mail list header still opens search", async () => {
  const page = await openInbox("title-bar-phone");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Resize sidebar" }).waitFor({ state: "detached" });
  const search = page.getByRole("button", { name: "Search", exact: true });
  expect(await search.count()).toBe(1);
  await search.click();
  await page.getByRole("dialog", { name: "Search and commands" }).waitFor();
});

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
