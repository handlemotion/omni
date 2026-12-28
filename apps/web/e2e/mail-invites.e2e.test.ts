import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { parseCalendar } from "@omni/mail-core/calendar";
import { applyCalendarPart, calendarArrivals, schema } from "@omni/db";
import { and, eq } from "drizzle-orm";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createMember,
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

const fixtures = join(import.meta.dirname, "../../../fixtures");
const invite = readFileSync(join(fixtures, "ics/google-invite.ics"), "utf8");

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let browser: Browser;

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  mailService = await startMailServiceEndpoint();
  const port = await freePort();
  worker = await startWorkerWithNetwork({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    port,
    vars: { BETTER_AUTH_URL: `http://127.0.0.1:${port}`, RATE_LIMIT_AUTH: "off" },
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

async function invited() {
  const org = await createOrg(db, "studio");
  await db.insert(schema.orgSetup).values({ orgId: org.id, step: "complete" });
  const address = `rodrigo-${Date.now()}@studio.example`;
  const member = await createMember(db, org.id, address);
  await db.update(schema.members).set({ role: "owner" }).where(eq(schema.members.id, member.id));
  const inbox = await createMailbox(db, org.id, address, "personal");
  await grant(db, org.id, inbox.id, member.id);
  const ics = invite
    .replaceAll("rodrigo@studio.example", address)
    .replace("Rodrigo@Studio.example", address);
  const seeded = await seedMessage(db, inbox, {
    subject: "Invitation: Acme × Studio: kickoff",
    fromAddress: "ana@acme.example",
    uid: 1,
    sentAt: new Date("2026-11-20T09:15:03Z"),
  });
  await db.insert(schema.attachments).values({
    orgId: org.id,
    messageId: seeded.messageId,
    filename: "invite.ics",
    mimeType: "text/calendar",
    size: ics.length,
    r2Key: `${org.id}/${inbox.id}/att/invite`,
  });
  const [part] = await calendarArrivals(db, [seeded.messageId]);
  if (!part) throw new Error("no calendar part");
  expect(await applyCalendarPart(db, part, parseCalendar(ics))).toMatchObject({
    status: "applied",
  });
  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, address);
  const context = await browser.newContext({
    timezoneId: "Europe/Madrid",
    viewport: { width: 1440, height: 900 },
  });
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  return {
    org,
    member,
    address,
    inbox,
    threadId: seeded.threadId,
    page: await context.newPage(),
    origin,
  };
}

const answerOf = (address: string) =>
  db
    .select({ response: schema.calendarAttendees.response })
    .from(schema.calendarAttendees)
    .where(eq(schema.calendarAttendees.address, address));

const replies = (mailboxId: string) =>
  db
    .select({ payload: schema.mailActions.payload })
    .from(schema.mailActions)
    .where(and(eq(schema.mailActions.mailboxId, mailboxId), eq(schema.mailActions.kind, "send")));

test("the thread shows the invitation with Yes, No and Maybe, and No answers it", async () => {
  const { org, address, inbox, threadId, page, origin } = await invited();
  await page.goto(new URL(`/${org.slug}/mail/all/${threadId}`, origin).toString());
  const card = page.getByRole("group", { name: "Invitation: Acme × Studio: kickoff" });
  await card.waitFor();
  await card.getByRole("button", { name: "No" }).click();
  await expect
    .poll(async () => (await answerOf(address)).map((a) => a.response))
    .toContain("declined");
  await expect
    .poll(async () =>
      (await replies(inbox.id)).map((r) => (r.payload as { subject: string }).subject),
    )
    .toEqual(["Declined: Acme × Studio: kickoff"]);
});

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}
