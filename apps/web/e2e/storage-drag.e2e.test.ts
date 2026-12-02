import { DOC_TYPE } from "@omni/docs/file";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  signInWithPersonalSpace,
  startMailServiceEndpoint,
  startWorkerWithNetwork,
  SYSTEM_MAIL_FROM,
} from "../../worker/e2e/support.ts";
import { openSpace } from "./spaces.ts";
import { uploadFiles } from "./uploads.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let browser: Browser;
let context: BrowserContext | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint();
  const port = await freePort();
  worker = await startWorkerWithNetwork({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    port,
    vars: { BETTER_AUTH_URL: `http://127.0.0.1:${port}` },
  });
  const system = await createOrg(database.db, "system");
  await createMailbox(database.db, system.id, SYSTEM_MAIL_FROM);
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
});

afterAll(async () => {
  await context?.close();
  await browser?.close();
  await worker?.close();
  await mailService?.close();
  await database?.teardown();
});

test("files and folders move by dragging within Drive and filing them under Pages", async () => {
  const page = await signedIn(`drag-${Date.now()}@gmail.test`, "/files");
  const teamspaceId = await openSpace(page);
  await page
    .getByRole("button", { name: "Upload", exact: true })
    .first()
    .waitFor({ timeout: 15_000 });
  const photos = await folder(page, { name: "Photos", teamspaceId });
  const projects = await nativePage(page, teamspaceId, "Projects");
  const drafts = await folder(page, { name: "Sketches", parentId: projects });
  await uploadFiles(page, [
    { name: "sunset.png", mimeType: "image/png", buffer: Buffer.from("sunset") },
    { name: "forest.png", mimeType: "image/png", buffer: Buffer.from("forest") },
  ]);
  await page.getByRole("row", { name: /forest\.png/ }).waitFor({ timeout: 30_000 });
  const sidebar = (name: string) => page.getByRole("link", { name, exact: true });

  await drag(
    page,
    page.getByRole("row", { name: /sunset\.png/ }),
    page.getByRole("row", { name: /Photos/ }),
  );
  await expect.poll(() => names(page, { parent: photos })).toEqual(["sunset.png"]);

  await page.getByRole("row", { name: /Photos/ }).evaluate((card) => {
    const files = new DataTransfer();
    files.items.add(new File(["dropped"], "dropped.txt", { type: "text/plain" }));
    for (const type of ["dragenter", "dragover", "drop"]) {
      card.dispatchEvent(
        new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: files }),
      );
    }
  });
  await expect
    .poll(() => names(page, { parent: photos }), { timeout: 30_000 })
    .toEqual(["dropped.txt", "sunset.png"]);

  await fileUnderProjects(page, /forest\.png/);
  await expect.poll(() => names(page, { parent: projects })).toEqual(["Sketches", "forest.png"]);

  await fileUnderProjects(page, /Photos/);
  await expect
    .poll(() => names(page, { parent: projects }))
    .toEqual(["Photos", "Sketches", "forest.png"]);
  expect(await names(page, { teamspace: teamspaceId })).toEqual(["Projects"]);
  expect(await names(page, { parent: photos })).toEqual(["dropped.txt", "sunset.png"]);
  await page.getByRole("row", { name: /Photos/ }).waitFor({ state: "detached" });

  await page
    .getByRole("navigation", { name: "Modules" })
    .getByRole("link", { name: "Pages" })
    .click();
  await sidebar("Projects").click();
  const sketches = page.getByRole("row", { name: /Sketches/ });
  await sketches.click();
  await page.waitForURL(new RegExp(`/pages/t/${teamspaceId}/${drafts}$`));
  expect(await names(page, { parent: drafts })).toEqual([]);
});

async function fileUnderProjects(page: Page, name: RegExp) {
  await page.getByRole("row", { name }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("row", { name: "Projects", exact: true }).press("Enter");
  await expect
    .poll(() => dialog.locator('[data-slot="breadcrumb-item"]').last().innerText())
    .toBe("Projects");
  await dialog.getByRole("button", { name: "Move here" }).click();
  await dialog.waitFor({ state: "hidden" });
}

async function drag(page: Page, from: Locator, to: Locator) {
  const a = await from.boundingBox();
  if (!a) throw new Error("nothing to drag");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 5 });
  await page.locator('[data-lifted="origin"]').waitFor({ timeout: 5000 });
  const b = await to.boundingBox();
  if (!b) throw new Error("nowhere to drop");
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
  await expect.poll(() => to.getAttribute("data-drive-target")).toBe("true");
  await page.mouse.up();
}

async function nativePage(page: Page, teamspaceId: string, name: string) {
  const headers = { origin: new URL(page.url()).origin };
  const opened = await page.request.post("/api/storage/uploads", {
    data: { teamspaceId, name, size: 0, mimeType: DOC_TYPE },
    headers,
  });
  expect(opened.status()).toBe(201);
  const { upload } = (await opened.json()) as { upload: { id: string } };
  const done = await page.request.post(`/api/storage/uploads/${upload.id}/complete`, { headers });
  expect(done.status()).toBe(200);
  return ((await done.json()) as { node: { id: string } }).node.id;
}

async function folder(
  page: Page,
  json: { name: string } & ({ teamspaceId: string } | { parentId: string }),
) {
  const response = await page.request.post("/api/storage/folders", {
    data: json,
    headers: { origin: new URL(page.url()).origin },
  });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { node: { id: string } }).node.id;
}

async function names(page: Page, where: { teamspace: string } | { parent: string }) {
  const response = await page.request.get("/api/storage/nodes", {
    params: { ...where, limit: "100" },
  });
  return ((await response.json()) as { nodes: { name: string }[] }).nodes.map((n) => n.name);
}

async function signedIn(email: string, path: string) {
  const origin = String(worker.url);
  const cookie = await signInWithPersonalSpace({ url: new URL(origin) }, database.db, email);
  await context?.close();
  context = await browser.newContext({ baseURL: origin, viewport: { width: 1400, height: 900 } });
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
