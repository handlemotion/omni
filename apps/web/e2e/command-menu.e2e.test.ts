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
import { openModule } from "./tabs.ts";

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

  await page.goto(new URL("/menu/files", origin).toString());
  await page.getByRole("main").waitFor();
  await page.keyboard.press("Control+k");
  await menu.waitFor();
  await page.keyboard.press("Control+k");
  await menu.waitFor({ state: "hidden" });

  await page.keyboard.press("/");
  await page.keyboard.type("shared with me");
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/files\/shared-with-me$/);
  await menu.waitFor({ state: "hidden" });
  await page.keyboard.press("/");
  await menu.getByRole("radio", { name: "Settings" }).click();
  await page.keyboard.type("passkey");
  await menu.getByRole("option", { name: "Security" }).click();
  await page.waitForURL(/\/settings\/security$/);

  await page.goto(new URL("/menu/mail/inbox", origin).toString());
  const row = page.getByText("Quarterly freight rates").first();
  await row.waitFor();
  await page.keyboard.press("/");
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

  await page.goto(new URL("/menu/files", origin).toString());
  await page.getByRole("main").waitFor();
  const [spaceId, chowId, pageId] = await page.evaluate(async () => {
    const post = async (path: string, body: object) => {
      const res = await fetch(`/api/storage/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      return (await res.json()) as { node: { id: string } } & {
        teamspace: { id: string };
        upload: { id: string };
      };
    };
    const space = (await post("teamspaces", { name: "Kitchen", private: true })).teamspace.id;
    const recipes = (await post("folders", { name: "Recipes", teamspaceId: space })).node.id;
    const chow = (await post("folders", { name: "Chow Mein", parentId: recipes })).node.id;
    const { upload } = await post("uploads", {
      name: "Notes",
      size: 0,
      mimeType: "text/vnd.omni.doc",
      teamspaceId: space,
    });
    const native = (await post(`uploads/${upload.id}/complete`, {})).node.id;
    await post("folders", { name: "Chow attachments", parentId: native });
    return [space, chow, native];
  });
  await page.goto(new URL(`/menu/pages/t/${spaceId}/${pageId}`, origin).toString());
  await page.getByRole("row", { name: "Chow attachments" }).waitFor();
  await openModule(page, "Drive");
  await page.waitForURL(new RegExp(`/files/t/${spaceId}$`));
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await menu.getByRole("radio", { name: "Drive", checked: true }).waitFor();
  const searched = page.waitForResponse(
    (response) => response.ok() && response.url().includes("/api/storage/search?q=chow"),
  );
  await page.keyboard.type("chow");
  await searched;
  await menu.getByRole("option", { name: "Chow Mein" }).waitFor();
  expect(await menu.getByRole("option", { name: "Chow attachments" }).count()).toBe(0);
  const screenshot = process.env.COMMAND_MENU_SHOT;
  if (screenshot) {
    await menu.getByLabel("Searching", { exact: true }).waitFor({ state: "hidden" });
    await menu.screenshot({ path: screenshot });
  }
  await menu.getByRole("option", { name: "Chow Mein" }).click();
  await page.waitForURL(new RegExp(`/files/t/${spaceId}/${chowId}$`));
  await context.close();
});
