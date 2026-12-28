import { readFileSync } from "node:fs";
import { createOrgWithOwner, schema } from "@omni/db";
import { parseMessage } from "@omni/mail-core";
import { sanitizeHtml } from "@omni/mail-core/clean";
import { eq } from "drizzle-orm";
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  grant,
  seedMessage,
  signIn,
  startMailServiceEndpoint,
  startWorker,
  SYSTEM_MAIL_FROM,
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

let seeded = 0;

async function openFixture(
  name: string,
  options: { theme: "light" | "dark" | "system"; colorScheme?: "light" | "dark" } = {
    theme: "light",
  },
) {
  const slug = `framefit${++seeded}`;
  const email = `sam@${slug}.test`;
  const system = await createOrg(db, `${slug}-system`);
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  const org = await createOrgWithOwner(db, { name: "Acme", slug, ownerEmail: email });
  const box = await createMailbox(db, org.orgId, email, "personal");
  await grant(db, org.orgId, box.id, org.memberId);
  const { message } = await parseMessage(
    readFileSync(new URL(`../../../fixtures/eml/${name}`, import.meta.url)),
  );
  const { threadId, messageId } = await seedMessage(db, box, {
    subject: message.subject ?? name,
    fromAddress: message.from?.address ?? "sender@example.com",
    uid: 1,
    text: message.text ?? "",
  });
  if (message.html) {
    const sanitized = sanitizeHtml(message.html, {
      proxyUrl: (src) => `/api/image-proxy?url=${encodeURIComponent(src)}`,
      cidUrl: () => null,
    });
    const htmlKey = `${org.orgId}/${box.id}/html/${messageId}.html`;
    const env = await worker.server
      .getWorker<{ MAIL_BUCKET: { put(key: string, body: string): Promise<unknown> } }>()
      .getEnv();
    await env.MAIL_BUCKET.put(htmlKey, sanitized.html);
    await db
      .update(schema.messages)
      .set({ htmlR2Key: htmlKey, remoteImageCount: sanitized.remoteImageCount })
      .where(eq(schema.messages.id, messageId));
  }

  const origin = String(worker.url);
  const cookie = await signIn({ url: new URL(origin) }, db, email);
  const context = await browser.newContext({
    colorScheme: options.colorScheme ?? (options.theme === "dark" ? "dark" : "light"),
  });
  if (options.theme !== "system") {
    await context.addInitScript((theme) => localStorage.setItem("theme", theme), options.theme);
  }
  await context.addCookies(
    cookie.split("; ").map((pair) => {
      const at = pair.indexOf("=");
      return { name: pair.slice(0, at), value: pair.slice(at + 1), url: origin };
    }),
  );
  const page = await context.newPage();
  await page.goto(new URL(`/inbox/${threadId}`, origin).toString());
  return { page, close: () => context.close() };
}

const FRAME = 'iframe[title="Full message"]';

test("an email that sizes its page to 100% height shows whole, never scrolls inside its frame, and the wheel over it scrolls the thread", async () => {
  const { page, close } = await openFixture("html-full-height-scroll.eml");
  const frame = page.locator(FRAME);
  await frame.and(page.locator("[data-scheme]")).waitFor();
  await expect
    .poll(() =>
      frame.evaluate((f: HTMLIFrameElement) => {
        const doc = f.contentDocument!;
        const end = [...doc.querySelectorAll("p")].at(-1)!.getBoundingClientRect().bottom;
        return Math.round(f.getBoundingClientRect().height) >= Math.round(end);
      }),
    )
    .toBe(true);
  const inside = await frame.evaluate((f: HTMLIFrameElement) => {
    const doc = f.contentDocument!;
    const scrolls = (el: Element) => el.scrollHeight > el.clientHeight + 1;
    return { html: scrolls(doc.documentElement), body: scrolls(doc.body) };
  });
  expect(inside).toEqual({ html: false, body: false });

  const scroller = await frame.evaluateHandle((f: HTMLIFrameElement) => {
    let el = f.parentElement;
    while (
      el &&
      !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))
    )
      el = el.parentElement;
    return el!;
  });
  const before = await scroller.evaluate((el: Element) => el.scrollTop);
  const box = await frame.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, Math.min(box!.y + 300, 600));
  await page.mouse.wheel(0, 800);
  await expect.poll(() => scroller.evaluate((el: Element) => el.scrollTop)).toBeGreaterThan(before);
  await close();
});

async function framePadding(
  frame: ReturnType<Awaited<ReturnType<typeof openFixture>>["page"]["locator"]>,
) {
  return frame.evaluate((f: HTMLIFrameElement) => {
    const doc = f.contentDocument;
    if (!doc?.defaultView) return null;
    const cs = doc.defaultView.getComputedStyle(doc.documentElement);
    return { left: Number.parseFloat(cs.paddingLeft), right: Number.parseFloat(cs.paddingRight) };
  });
}

test("table HTML emails without their own side padding keep the frame gutters, while self-padded layouts stay edge-to-edge", async () => {
  const unpadded = await openFixture("newsletter-html-only.eml");
  const unpaddedFrame = unpadded.page.locator(FRAME);
  await unpaddedFrame.and(unpadded.page.locator("[data-scheme]")).waitFor();
  expect(await framePadding(unpaddedFrame)).toEqual({ left: 20, right: 20 });
  await unpadded.close();

  const padded = await openFixture("receipt-dark-mode-partial.eml");
  const paddedFrame = padded.page.locator(FRAME);
  await paddedFrame.and(padded.page.locator("[data-scheme]")).waitFor();
  expect(await framePadding(paddedFrame)).toEqual({ left: 0, right: 0 });
  await padded.close();
});
