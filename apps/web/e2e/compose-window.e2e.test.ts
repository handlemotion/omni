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

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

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
  return { page, mailboxId: own.id };
}

test("a new email is kept as a draft when its window closes, reopens from Drafts, and leaves none once sent", async () => {
  const { page, mailboxId } = await inbox("compose-web", ["Lunch plans"]);
  const drafts = () =>
    db.select().from(schema.drafts).where(eq(schema.drafts.mailboxId, mailboxId));
  const composer = page.getByRole("dialog", { name: "New email" });
  const subject = composer.getByRole("textbox", { name: "Subject" });

  await page.getByRole("button", { name: "Compose" }).click();
  await composer.getByRole("combobox", { name: "To" }).fill("client@example.test");
  await composer.getByRole("combobox", { name: "To" }).press("Enter");
  await subject.fill("Quote for March");
  await page.getByRole("row", { name: "Lunch plans" }).click();
  await page.getByRole("region", { name: "Conversation" }).waitFor();
  expect(await subject.inputValue()).toBe("Quote for March");
  await composer.getByRole("button", { name: "Close" }).click();
  await composer.waitFor({ state: "detached" });
  await expect
    .poll(async () => (await drafts()).map((d) => d.subject))
    .toEqual(["Quote for March"]);

  await page.getByRole("link", { name: "Drafts" }).click();
  await page.getByRole("row", { name: /Quote for March/ }).click();
  await expect.poll(() => subject.inputValue()).toBe("Quote for March");
  await subject.fill("Quote for April");
  await expect
    .poll(async () => (await drafts()).map((d) => d.subject))
    .toEqual(["Quote for April"]);

  await composer.getByRole("button", { name: "Send", exact: true }).click();
  await composer.waitFor({ state: "detached" });
  await expect.poll(async () => (await drafts()).length).toBe(0);
  const sent = await db
    .select({ payload: schema.mailActions.payload })
    .from(schema.mailActions)
    .where(and(eq(schema.mailActions.mailboxId, mailboxId), eq(schema.mailActions.kind, "send")));
  expect(sent).toMatchObject([{ payload: { subject: "Quote for April" } }]);
});
