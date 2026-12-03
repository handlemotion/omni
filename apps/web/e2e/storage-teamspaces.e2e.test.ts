import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
  createOrg,
  createTestDatabase,
  signIn,
  startMailServiceEndpoint,
  startWorkerWithNetwork,
  SYSTEM_MAIL_FROM,
  type TestDb,
} from "../../worker/e2e/support.ts";
import { uploadFiles } from "./uploads.ts";
import { openInNewTab } from "./tabs.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let browser: Browser;
let context: BrowserContext | undefined;
const SHOTS = process.env.TEAMSPACE_SHOTS;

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
  await context?.close();
  await browser?.close();
  await worker?.close();
  await mailService?.close();
  await database?.teardown();
});

test("a member makes a private teamspace from the sidebar, files land in it, and a colleague outside it never sees it", async () => {
  const org = await createOrg(db, "teamspaces");
  await createMailbox(db, org.id, `hello-${Date.now()}@teamspaces.test`);
  const ana = await createMember(db, org.id, `ana-${Date.now()}@teamspaces.test`);
  const ben = await createMember(db, org.id, `ben-${Date.now()}@teamspaces.test`);
  const { page, api } = await signedIn(ana.id, org.id, org.slug);

  await page.getByText("No spaces yet", { exact: true }).waitFor({ timeout: 30_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/empty.png` });
  await page.getByRole("button", { name: "New space" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Name" }).fill("Legal");
  await dialog.getByRole("switch", { name: "Private" }).check({ force: true });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/new.png` });
  await dialog.getByRole("button", { name: "Create" }).click();
  await page.waitForURL(/\/files\/t\/[^/?]+/);
  const teamspaceId = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1)!);

  await page.getByText("No files yet", { exact: true }).waitFor();
  await uploadFiles(page, {
    name: "nda.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("secret"),
  });
  await page.getByRole("row", { name: /nda\.txt/ }).waitFor({ timeout: 30_000 });
  const [nda] = await db
    .select()
    .from(schema.storageNodes)
    .where(eq(schema.storageNodes.name, "nda.txt"));
  expect([nda?.space, nda?.teamspaceId]).toEqual(["teamspace", teamspaceId]);
  await expect.poll(() => page.getByRole("link", { name: "Legal" }).count()).toBeGreaterThan(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/teamspace.png` });

  await page.getByRole("link", { name: "Recents" }).click();
  await page.waitForURL(/\/files\/recents/);
  await page.getByRole("row", { name: /nda\.txt/ }).waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/recents.png` });
  await page.getByRole("row", { name: /nda\.txt/ }).click();
  await page.waitForURL(
    (url) =>
      url.pathname.endsWith(`/files/t/${encodeURIComponent(teamspaceId)}`) &&
      url.searchParams.get("file") === nda?.id,
  );
  await page.goBack();
  await page.waitForURL(/\/files\/recents/);
  await page.goBack();
  await page.locator("header").getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("dialog").getByText("Owner").waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/settings.png` });
  await page.keyboard.press("Escape");

  const other = await signedIn(ben.id, org.id, org.slug);
  await other.page.getByText("No spaces yet", { exact: true }).waitFor({ timeout: 30_000 });
  expect(await other.page.getByText("Legal").count()).toBe(0);
  const inside = await other.api("GET", `/api/storage/teamspaces`);
  expect(inside.teamspaces).toEqual([]);

  const design = await api("POST", "/api/storage/teamspaces", { name: "Design" });
  await other.page.reload();
  await other.page.getByText("Browse spaces", { exact: true }).click();
  if (SHOTS) await other.page.screenshot({ path: `${SHOTS}/browse.png` });
  await other.page.getByRole("dialog").getByRole("button", { name: "Join" }).click();
  await other.page.waitForURL(new RegExp(`/files/t/${design.teamspace.id}`));
  await expect
    .poll(() => other.page.getByRole("link", { name: "Design" }).count())
    .toBeGreaterThan(0);
  await expect.poll(() => other.page.getByText("Browse spaces", { exact: true }).count()).toBe(0);
});

test("a page opens from its space and keeps uploads and folders under Attachments", async () => {
  const org = await createOrg(db, "product-studio");
  await createMailbox(db, org.id, "hello@product-studio.test");
  const member = await createMember(db, org.id, `pages-${Date.now()}@studio.test`);
  const { page, api } = await signedIn(member.id, org.id, org.slug);
  const { teamspace } = await api("POST", "/api/storage/teamspaces", { name: "Product Studio" });
  const root = { teamspaceId: teamspace.id as string };
  const create = async (name: string) => {
    const { upload } = await api("POST", "/api/storage/uploads", {
      ...root,
      name,
      size: 0,
      mimeType: "text/vnd.omni.doc",
    });
    return (await api("POST", `/api/storage/uploads/${upload.id}/complete`)).node.id as string;
  };
  const id = await create("Launch Plan");
  await create("Research Notes");
  await create("Weekly Review");
  await api("POST", "/api/storage/folders", { ...root, name: "Archive" });
  await page.goto(new URL(`/${org.slug}/pages/t/${root.teamspaceId}`, page.url()).href);
  await page.waitForURL(new RegExp(`/pages\\?space=${root.teamspaceId}$`));
  const sidebar = page.locator('[data-slot="sidebar"]');
  const card = page.getByRole("row", { name: /Launch Plan/ });
  await card.waitFor({ timeout: 45_000 });
  await page.getByRole("row", { name: /Weekly Review/ }).waitFor();
  expect(await page.getByRole("row", { name: /Archive/ }).count()).toBe(0);
  await card.click();
  await page.waitForURL(new RegExp(`/pages/t/${root.teamspaceId}/${id}$`));
  await page.getByRole("heading", { name: "Launch Plan", exact: true }).waitFor();
  const body = page.locator(".document-page");
  await body.click();
  await page.keyboard.insertText(
    "The launch is scheduled for Thursday. Review the release checklist and the assets below.",
  );
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/page-editor.png`,
      clip: { x: 0, y: 0, width: 1280, height: 420 },
    });
  await expect
    .poll(
      async () => {
        const answer = await page.request.get(
          new URL(`/api/storage/files/${id}/content`, page.url()).href,
          {
            headers: { "omni-workspace": org.id },
          },
        );
        return answer.text();
      },
      { timeout: 12_000 },
    )
    .toContain("The launch is scheduled for Thursday.");

  const inline = page.getByRole("region", { name: "Attachments", exact: true });
  const chooser = page.waitForEvent("filechooser");
  await inline.getByRole("button", { name: "New", exact: true }).click();
  await page.getByRole("menuitem", { name: "Upload files" }).click();
  await (
    await chooser
  ).setFiles([
    {
      name: "Release checklist.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Confirm launch date"),
    },
    {
      name: "Press contacts.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("team,contact\npress,Jamie"),
    },
  ]);
  const uploads = inline.getByRole("row", { name: /Release checklist/ });
  await uploads.waitFor({ timeout: 30_000 });
  await api("POST", "/api/storage/folders", { parentId: id, name: "Launch Assets" });
  await inline.getByRole("row", { name: /Launch Assets/ }).waitFor();
  await body.getByText(/The launch is scheduled/).waitFor();
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/page-attachments.png`,
      clip: { x: 0, y: 0, width: 1280, height: 565 },
    });

  await sidebar.getByRole("radio", { name: "Attachments" }).click();
  await sidebar.getByRole("link", { name: "Launch Assets", exact: true }).waitFor();
  await sidebar.getByRole("link", { name: "Release checklist.txt", exact: true }).waitFor();
  await inline.getByRole("row", { name: /Launch Assets/ }).waitFor();
  await body.getByText(/The launch is scheduled/).waitFor();
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/page-attachment-sidebar.png`,
      clip: { x: 0, y: 0, width: 1280, height: 565 },
    });

  await uploads.click();
  await page
    .getByRole("region", { name: "Release checklist.txt" })
    .getByText("Confirm launch date")
    .waitFor();
  await body.getByText(/The launch is scheduled/).waitFor();
  await page.goBack();
  const insert = page.getByRole("complementary", { name: "Insert" });
  await insert.getByRole("button", { name: "Close Insert" }).click();
  await insert.waitFor({ state: "hidden" });
  await uploads.waitFor();
  if (SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: `${SHOTS}/page-phone.png`,
      clip: { x: 0, y: 0, width: 390, height: 640 },
    });
    await page.setViewportSize({ width: 1280, height: 800 });
  }

  await openInNewTab(page, "Drive");
  await page.getByRole("row", { name: /Archive/ }).waitFor();
  expect(await page.getByRole("row", { name: /Launch Plan|Release checklist/ }).count()).toBe(0);
  await uploadFiles(page, {
    name: "Readme.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Project references\n\nRead the release playbook first."),
  });
  const readme = page.getByRole("row", { name: /Readme\.md/ });
  await readme.click({ timeout: 30_000 });
  await page.getByRole("heading", { name: "Project references" }).waitFor();
  await page.getByText("Read the release playbook first.").waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/drive-markdown.png` });

  await page.goto(new URL(`/${org.slug}/files/t/${root.teamspaceId}/${id}`, page.url()).href);
  await page.waitForURL(new RegExp(`/pages/t/${root.teamspaceId}/${id}$`));
  await page.getByRole("heading", { name: "Launch Plan", exact: true }).waitFor();
  expect(await page.getByRole("row", { name: /Readme\.md/ }).count()).toBe(0);
});

test("a folder shared out of a private space shows in the recipient's Recents", async () => {
  const org = await createOrg(db, "shared-folders");
  await createMailbox(db, org.id, `hello-${Date.now()}@shared-folders.test`);
  const ana = await createMember(db, org.id, `ana-${Date.now()}@shared-folders.test`);
  const ben = await createMember(db, org.id, `ben-${Date.now()}@shared-folders.test`);
  const owner = await signedIn(ana.id, org.id, org.slug);
  const legal = await owner.api("POST", "/api/storage/teamspaces", {
    name: "Legal",
    private: true,
  });
  const folder = await owner.api("POST", "/api/storage/folders", {
    name: "Board pack",
    teamspaceId: legal.teamspace.id,
  });
  const [benUser] = await db
    .select({ email: schema.users.email })
    .from(schema.users)
    .innerJoin(schema.members, eq(schema.members.userId, schema.users.id))
    .where(eq(schema.members.id, ben.id));
  await db
    .update(schema.users)
    .set({ emailVerified: true })
    .where(eq(schema.users.email, benUser?.email ?? ""));
  const email = encodeURIComponent(benUser?.email ?? "");
  await owner.api("PUT", `/api/storage/nodes/${folder.node.id}/sharing/people/${email}`, {
    role: "viewer",
  });

  const { page } = await signedIn(ben.id, org.id, org.slug);
  await page.getByRole("link", { name: "Recents" }).click();
  await page.getByRole("row", { name: /Board pack/ }).waitFor({ timeout: 30_000 });
  expect(await page.getByRole("row", { name: /Board pack/ }).count()).toBe(1);
  await page.getByRole("row", { name: /Board pack/ }).click();
  await page.waitForURL(/\/s\/[^/?]+/);
});

test("the Pages home reads a space's pages only once its section nears the screen", async () => {
  const org = await createOrg(db, "many-spaces");
  await createMailbox(db, org.id, `hello-${Date.now()}@many-spaces.test`);
  const ana = await createMember(db, org.id, `ana-${Date.now()}@many-spaces.test`);
  const { page, api } = await signedIn(ana.id, org.id, org.slug);
  const spaces = 80;
  for (let i = 0; i < spaces; i++) {
    const { teamspace } = await api("POST", "/api/storage/teamspaces", {
      name: `Space ${String(i).padStart(2, "0")}`,
    });
    const { upload } = await api("POST", "/api/storage/uploads", {
      teamspaceId: teamspace.id,
      name: `Notes ${i}`,
      size: 0,
      mimeType: "text/vnd.omni.doc",
    });
    await api("POST", `/api/storage/uploads/${upload.id}/complete`);
  }
  const listed = (await api("GET", "/api/storage/teamspaces")) as {
    teamspaces: { id: string; name: string }[];
  };
  const lastName = `Space ${spaces - 1}`;
  const lastId = listed.teamspaces.find((space) => space.name === lastName)?.id;
  const lastAsked = Promise.withResolvers<void>();
  const asked = new Set<string>();
  page.on("request", (request) => {
    const teamspace = new URL(request.url()).pathname.match(/\/api\/pages\/spaces\/([^/]+)$/)?.[1];
    if (!teamspace) return;
    asked.add(teamspace);
    if (teamspace === lastId) lastAsked.resolve();
  });
  await page.goto(new URL(`/${org.slug}/pages`, page.url()).href);
  const last = page.getByRole("link", { name: lastName, exact: true });
  await last.waitFor({ state: "attached", timeout: 30_000 });
  await page.getByRole("row", { name: /Notes 0/ }).waitFor({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  expect(lastId).toBeTruthy();
  expect(asked.size).toBeGreaterThan(0);
  expect(asked.size).toBeLessThan(spaces / 2);
  expect(asked.has(lastId ?? "")).toBe(false);

  await page.getByRole("region", { name: lastName, exact: true }).scrollIntoViewIfNeeded();
  await lastAsked.promise;
});

test("a space's row deletes the space from its menu, and right-clicking a row selects no text", async () => {
  const org = await createOrg(db, "delete-spaces");
  await createMailbox(db, org.id, `hello-${Date.now()}@delete-spaces.test`);
  const ana = await createMember(db, org.id, `ana-${Date.now()}@delete-spaces.test`);
  const { page, api } = await signedIn(ana.id, org.id, org.slug);
  const old = await api("POST", "/api/storage/teamspaces", { name: "Old projects" });
  await api("POST", "/api/storage/teamspaces", { name: "Kept" });
  await page.reload();

  const row = page.getByRole("link", { name: "Old projects" });
  await row.waitFor({ timeout: 30_000 });
  expect(await row.evaluate((link) => getComputedStyle(link).userSelect)).toBe("none");
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete space" }).click();

  await expect.poll(() => row.count(), { timeout: 15_000 }).toBe(0);
  expect(await page.getByRole("link", { name: "Kept" }).count()).toBeGreaterThan(0);
  const left = await db
    .select()
    .from(schema.storageTeamspaces)
    .where(eq(schema.storageTeamspaces.id, old.teamspace.id));
  expect(left).toEqual([]);
});

test("a space's title changes its icon, and a folder's rows offer none", async () => {
  const org = await createOrg(db, "space-icons");
  await createMailbox(db, org.id, `hello-${Date.now()}@space-icons.test`);
  const ana = await createMember(db, org.id, `ana-${Date.now()}@space-icons.test`);
  const { page, api } = await signedIn(ana.id, org.id, org.slug);
  const launch = await api("POST", "/api/storage/teamspaces", { name: "Launch" });
  await api("POST", "/api/storage/folders", { name: "Plans", teamspaceId: launch.teamspace.id });
  await page.reload();

  const sidebarRow = (name: string) =>
    page.locator('[data-slot="sidebar-item"]', { hasText: new RegExp(`^${name}$`) });
  const row = sidebarRow("Launch");
  await row.waitFor({ timeout: 30_000 });
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Change icon" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "Rocket" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.waitFor({ state: "detached" });

  const { teamspaces } = await api("GET", "/api/storage/teamspaces");
  expect(
    teamspaces.map((each: { name: string; icon: string | null }) => [each.name, each.icon]),
  ).toEqual([["Launch", "rocket"]]);

  const plans = sidebarRow("Plans");
  await plans.waitFor();
  expect(await plans.evaluate((link) => link.tagName)).toBe("A");
  await plans.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add to Favorites" }).waitFor();
  expect(await page.getByRole("menuitem", { name: "Change icon" }).count()).toBe(0);
  await page.keyboard.press("Escape");
  const folder = page.getByRole("row", { name: /Plans/ });
  await folder.waitFor();
  await folder.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Share" }).waitFor();
  expect(await page.getByRole("menuitem", { name: "Change icon" }).count()).toBe(0);
});

async function signedIn(memberId: string, orgId: string, slug: string) {
  const origin = String(worker.url);
  const [user] = await db
    .select({ email: schema.users.email })
    .from(schema.users)
    .innerJoin(schema.members, eq(schema.members.userId, schema.users.id))
    .where(eq(schema.members.id, memberId));
  if (!user) throw new Error("no such member");
  const cookie = await signIn({ url: new URL(origin) }, db, user.email);
  await context?.close();
  context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
  });
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page: Page = await context.newPage();
  await page.goto(new URL(`/${slug}/files`, origin).toString());
  const api = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(new URL(path, origin), {
      method,
      headers: {
        cookie,
        "omni-workspace": orgId,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
    // oxlint-disable-next-line typescript/no-explicit-any -- test reads of JSON answers
    return (text ? JSON.parse(text) : null) as any;
  };
  return { page, api };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  }) satisfies Promise<number>;
}
