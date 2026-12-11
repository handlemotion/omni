import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { createOrgWithOwner } from "@omni/db";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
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
import { openSpace } from "./spaces.ts";
import { asDesktopApp, newTab, openModule, openNotifications, showsTab, tabNames } from "./tabs.ts";
import { uploadFiles } from "./uploads.ts";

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

async function openInbox(slug: string, options: { reducedMotion?: "reduce" } = {}) {
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const box = await createMailbox(db, acme.orgId, email, "personal");
  await grant(db, acme.orgId, box.id, acme.memberId);
  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ...options,
  });
  await asDesktopApp(context);
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL("/inbox", origin).toString());
  await shows(page, "mail");
  return page;
}

const LABELS = { mail: "Inbox", files: "Drive", pages: "Pages", calendar: "Calendar" } as const;
const shows = (page: Page, id: keyof typeof LABELS) => showsTab(page, LABELS[id]);
const strip = (page: Page) => page.getByRole("navigation", { name: "Modules" });
const navShown = (page: Page) =>
  page
    .locator("[data-module-nav]:not([hidden])")
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-module-nav")));

test("the strip opens each module in the tab in front and the sidebar swaps to its nav at once", async () => {
  const page = await openInbox("strip");
  for (const [name, path, id] of [
    ["Drive", "/files", "files"],
    ["Calendar", "/calendar", "calendar"],
    ["Pages", "/pages", "pages"],
    ["Mail", "/mail/inbox", "mail"],
  ] as const) {
    await openModule(page, name);
    await page.waitForURL((url) => place(url) === path);
    await shows(page, id);
    await strip(page).locator(`a[aria-current="page"][aria-label="${name}"]`).waitFor();
    expect(await navShown(page)).toEqual([id]);
  }
  expect(await tabNames(page)).toEqual(["Inbox"]);
});

test("a module opens where this tab last was in it, and a new tab keeps those places", async () => {
  const page = await openInbox("places");
  await page.getByRole("link", { name: "Sent", exact: true }).click();
  await page.waitForURL((url) => place(url) === "/mail/sent");
  await showsTab(page, "Sent");
  await openModule(page, "Drive");
  await page.getByRole("link", { name: "Recents", exact: true }).click();
  await page.waitForURL((url) => place(url) === "/files/recents");
  await shows(page, "files");

  await openModule(page, "Mail");
  await page.waitForURL((url) => place(url) === "/mail/sent");
  await openModule(page, "Drive");
  await page.waitForURL((url) => place(url) === "/files/recents");

  await newTab(page);
  expect(await tabNames(page)).toEqual(["Drive", "Drive"]);
  await openModule(page, "Mail");
  await page.waitForURL((url) => place(url) === "/mail/sent");
  await page.getByRole("link", { name: "All mail", exact: true }).click();
  await page.waitForURL((url) => place(url) === "/mail/all");
  await showsTab(page, "All mail");
  expect(await tabNames(page)).toEqual(["Drive", "All mail"]);

  await page.getByRole("navigation", { name: "Tabs" }).getByRole("link", { name: "Drive" }).click();
  await page.waitForURL((url) => place(url) === "/files/recents");
  await openModule(page, "Mail");
  await page.waitForURL((url) => place(url) === "/mail/sent");
});

test("Notifications open as a drawer over the page, which keeps its tab, nav and module", async () => {
  const page = await openInbox("notifications-nav");
  await openModule(page, "Calendar");
  await page.waitForURL((url) => place(url) === "/calendar");
  expect(await navShown(page)).toEqual(["calendar"]);

  await openNotifications(page);
  expect(place(page.url())).toBe("/calendar");
  await showsTab(page, "Calendar");
  expect(await navShown(page)).toEqual(["calendar"]);
  await strip(page).locator('a[aria-current="page"][aria-label="Calendar"]').waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#notifications-panel[inert]").waitFor({ state: "attached" });
});

test("Tab never lands in a module's nav that isn't shown", async () => {
  const page = await openInbox("inert");
  const drive = page.locator('[data-module-nav="files"] a').first();
  expect(await drive.count()).toBe(0);
  await openModule(page, "Drive");
  await shows(page, "files");
  await openModule(page, "Mail");
  await shows(page, "mail");
  await drive.evaluate((link) => (link as HTMLElement).focus());
  expect(await drive.evaluate((link) => document.activeElement === link)).toBe(false);
  await openModule(page, "Drive");
  await shows(page, "files");
  await drive.evaluate((link) => (link as HTMLElement).focus());
  expect(await drive.evaluate((link) => document.activeElement === link)).toBe(true);
});

test("switching module keeps a document's edits", async () => {
  const page = await openInbox("blocked");
  await openModule(page, "Drive");
  await shows(page, "files");
  await openSpace(page);
  const spaceAt = page.url();
  await page
    .getByRole("button", { name: "Upload", exact: true })
    .first()
    .waitFor({ timeout: 15_000 });
  await uploadFiles(page, {
    name: "plan.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Plan\n"),
  });
  await page.getByRole("row", { name: /plan\.md/ }).click();
  const editor = page.locator("[contenteditable=true]");
  await editor.getByRole("heading", { name: "Plan" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" B");
  await editor.getByRole("heading", { name: "Plan B" }).waitFor();
  const fileId = new URL(page.url()).searchParams.get("file");
  expect(fileId).toBeTruthy();

  await openModule(page, "Calendar");
  await page.waitForURL((url) => place(url) === "/calendar");
  await shows(page, "calendar");
  await expect
    .poll(
      () =>
        page.evaluate(
          async (id) => (await fetch(`/api/storage/files/${id}/content`)).text(),
          fileId,
        ),
      { timeout: 15_000 },
    )
    .toContain("# Plan B");

  await page.goto(spaceAt);
  await page.getByRole("row", { name: /plan\.md/ }).click();
  await page.locator("[contenteditable=true]").getByRole("heading", { name: "Plan B" }).waitFor();
});

async function workspaceOf(page: Page) {
  const { origin, pathname } = new URL(page.url());
  const slug = decodeURIComponent(pathname.split("/")[1] ?? "");
  const listed = await page.request.get(`${origin}/api/workspaces?include=personal`);
  const { workspaces } = (await listed.json()) as { workspaces: { id: string; slug: string }[] };
  const id = workspaces.find((each) => each.slug === slug)?.id ?? "";
  const call = async (method: "POST" | "PUT", path: string, data: unknown) => {
    const response = await page.request.fetch(`${origin}/api/storage${path}`, {
      method,
      data,
      headers: { "omni-workspace": id },
    });
    if (response.status() >= 300) throw new Error(`${method} ${path}: ${response.status()}`);
    return response.json() as Promise<{ node: { id: string }; upload: { id: string } }>;
  };
  return { origin, slug, call };
}

async function pageInFolder(page: Page, teamspaceId: string) {
  const { call } = await workspaceOf(page);
  const folder = (await call("POST", "/folders", { teamspaceId, name: "Episodes" })).node.id;
  const body = Buffer.from("04 Yomo");
  const { upload } = await call("POST", "/uploads", {
    parentId: folder,
    name: "04 Yomo",
    size: body.length,
    mimeType: "text/vnd.omni.doc",
  });
  await call("PUT", `/uploads/${upload.id}/parts/1`, body);
  const made = (await call("POST", `/uploads/${upload.id}/complete`, {})).node.id;
  return { folder, page: made };
}

test("Pages opens Pages again after a page's trail led into its Drive folder", async () => {
  const page = await openInbox("pages-trail");
  await openModule(page, "Drive");
  const space = await openSpace(page);
  const filed = await pageInFolder(page, space);
  const { origin, slug } = await workspaceOf(page);
  const pageAt = `/pages/t/${space}/${filed.page}`;
  await page.goto(`${origin}/${slug}${pageAt}`);
  await shows(page, "pages");

  await page.getByRole("main").getByRole("link", { name: "Episodes", exact: true }).click();
  await page.waitForURL((url) => place(url) === `/files/t/${space}/${filed.folder}`);
  await shows(page, "files");

  await openModule(page, "Pages");
  await page.waitForURL((url) => place(url) === pageAt);
  await shows(page, "pages");
  expect(place(page.url())).toBe(pageAt);
});

test("a tab that kept a Drive folder as its Pages place opens Pages' home after one bounce", async () => {
  const page = await openInbox("pages-stale");
  await openModule(page, "Drive");
  const space = await openSpace(page);
  const filed = await pageInFolder(page, space);
  const { slug } = await workspaceOf(page);
  const stale = `/${slug}/pages/t/${space}/${filed.folder}`;
  await page.evaluate(
    ({ key, stale }) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as {
        tabs: { places?: Record<string, string> }[];
      };
      for (const tab of saved.tabs) tab.places = { ...tab.places, pages: stale };
      localStorage.setItem(key, JSON.stringify(saved));
    },
    { key: `omni:tabs:${slug}`, stale },
  );
  await page.reload();
  await shows(page, "files");

  await openModule(page, "Pages");
  await page.waitForURL((url) => place(url) === `/files/t/${space}/${filed.folder}`);
  await shows(page, "files");
  const tile = strip(page).getByRole("link", { name: "Pages", exact: true });
  await expect.poll(() => tile.getAttribute("href")).toBe(`/${slug}/pages`);
  await openModule(page, "Pages");
  await page.waitForURL((url) => place(url) === "/pages");
  await shows(page, "pages");
});

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("the retired Clients module has no launcher or routes", async () => {
  const page = await openInbox("retired-clients");
  await strip(page).getByRole("link", { name: "Pages", exact: true }).waitFor();
  expect(await strip(page).getByRole("link", { name: "Clients", exact: true }).count()).toBe(0);
  const oldRoute = page.url().replace(/\/mail\/inbox.*$/, "/crm/companies");
  await page.goto(oldRoute);
  await page.waitForURL((url) => place(url) === "/mail/inbox");
  await shows(page, "mail");
  const status = await page.evaluate(async () => (await fetch("/api/crm/companies")).status);
  expect(status).toBe(404);
});
