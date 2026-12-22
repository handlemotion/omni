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
import { moduleSwitcher, openNotifications, showsNotifications } from "./tabs.ts";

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

async function openInbox(slug: string) {
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const box = await createMailbox(db, acme.orgId, email, "personal");
  await grant(db, acme.orgId, box.id, acme.memberId);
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
  await page.goto(new URL(`/${slug}/mail/inbox`, origin).toString());
  await moduleSwitcher(page).waitFor();
  return page;
}

const SHOTS = process.env.SHELL_SHOTS;

const middle = (box: { y: number; height: number } | null) => {
  if (!box) throw new Error("not on screen");
  return box.y + box.height / 2;
};

test("in a browser there are no tabs: a grey title bar holds the workspace switcher, search and Notifications (a drawer), a module rail runs down the left, and the white island starts under the bar", async () => {
  const page = await openInbox("title-bar");
  expect(await page.getByRole("navigation", { name: "Tabs" }).count()).toBe(0);
  expect(await page.getByRole("button", { name: /^(Previous|Next) page$/ }).count()).toBe(0);
  const switcher = page.getByRole("button", { name: /^Switch workspace, currently Acme/ });
  expect(await switcher.count()).toBe(1);
  const at = await switcher.boundingBox();
  if (!at) throw new Error("no workspace switcher");
  expect(at.x).toBeLessThan(16);
  const card = await page.locator('[data-slot="sidebar-inset"]').boundingBox();
  if (!card) throw new Error("no page");
  expect(card.y).toBeGreaterThanOrEqual(at.y + at.height);
  const nav = await page.locator('[data-slot="sidebar"]').first().boundingBox();
  expect(nav?.y).toBe(card.y - 1);

  const rail = page.getByRole("navigation", { name: "Modules" });
  const tiles = rail.getByRole("link");
  expect(
    await tiles.evaluateAll((links) => links.map((l) => l.getAttribute("aria-label"))),
  ).toEqual(["Mail", "Drive", "Calendar", "Settings"]);
  const railBox = await rail.boundingBox();
  if (!railBox || !nav) throw new Error("no rail");
  expect(railBox.x + railBox.width).toBeLessThanOrEqual(nav.x);
  await rail.getByRole("link", { name: "Calendar" }).click();
  await page.waitForURL((url) => place(url) === "/calendar");
  expect(await rail.locator('[aria-current="page"]').getAttribute("aria-label")).toBe("Calendar");
  await rail.getByRole("link", { name: "Mail" }).click();
  await page.waitForURL((url) => place(url).startsWith("/mail/inbox"));

  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("dialog", { name: "Search and commands" }).waitFor();
  await page.keyboard.press("Escape");

  const bell = await page.getByRole("button", { name: /^Notifications/ }).boundingBox();
  if (!bell) throw new Error("no notifications button");
  expect(Math.abs(middle(bell) - middle(at))).toBeLessThan(2);
  expect(bell.x).toBeGreaterThan(card.x + card.width / 2);
  await openNotifications(page);
  expect(place(page.url())).toBe("/mail/inbox");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/notifications.png` });
  await page.keyboard.press("Escape");
  await page.locator("#notifications-panel[inert]").waitFor({ state: "attached" });

  await page.goto(page.url().replace(/\/mail\/inbox.*$/, "/notifications"));
  await page.waitForURL((url) => place(url) === "/mail/inbox");
  await showsNotifications(page);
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
  await moduleSwitcher(page).waitFor();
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

test("Reload sits in the title bar beside search and fetches the list again; on a phone it stays in the list header", async () => {
  const page = await openInbox("title-bar-reload");
  const reload = page.getByRole("button", { name: "Reload", exact: true });
  expect(await reload.count()).toBe(1);
  const search = await page.getByRole("button", { name: "Search", exact: true }).boundingBox();
  const box = await reload.boundingBox();
  if (!search || !box) throw new Error("no title bar buttons");
  expect(Math.abs(box.y - search.y)).toBeLessThan(2);
  expect(box.x).toBeGreaterThan(search.x);
  const refetched = page.waitForResponse((r) => r.url().includes("/api/threads?") && r.ok());
  await reload.click();
  await refetched;

  await page.setViewportSize({ width: 390, height: 800 });
  await page.getByRole("button", { name: "Resize sidebar" }).waitFor({ state: "detached" });
  expect(await reload.count()).toBe(1);
});

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
