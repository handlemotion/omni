import { readFileSync } from "node:fs";
import { createOrgWithOwner, schema } from "@omni/db";
import { parseMessage } from "@omni/mail-core";
import { sanitizeHtml } from "@omni/mail-core/clean";
import { eq } from "drizzle-orm";
import { chromium, type Browser, type Page } from "playwright-core";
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
  options: { theme: "light" | "dark" | "system"; colorScheme?: "light" | "dark" },
) {
  const slug = `scheme${++seeded}`;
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

async function frameScheme(page: Page) {
  const frame = page.locator(FRAME);
  await frame.and(page.locator("[data-scheme]")).waitFor();
  return frame.getAttribute("data-scheme");
}

function measureLines(page: Page) {
  return page.evaluate((selector) => {
    const frame = document.querySelector<HTMLIFrameElement>(selector);
    const doc = frame?.contentDocument;
    if (!frame || !doc) throw new Error("no message frame");
    const rgba = (value: string) => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(value);
      if (!m) throw new Error(`unexpected colour ${value}`);
      return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
    };
    const over = (top: number[], under: number[]) =>
      [0, 1, 2]
        .map((i) => (top[i] ?? 0) * (top[3] ?? 1) + (under[i] ?? 0) * (1 - (top[3] ?? 1)))
        .concat(1);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => {
        const s = v / 255;
        return s <= 0.039_28 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
    };
    const chain = (el: Element | null) => {
      const layers: number[][] = [];
      for (let node = el; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        layers.push(rgba(style.backgroundColor));
      }
      return layers;
    };
    const behind = [...chain(frame), [255, 255, 255, 1]].reduceRight((under, top) =>
      over(top, under),
    );
    const lines: { text: string; contrast: number }[] = [];
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const text = node.textContent?.trim();
      if (!el || !text || el.getClientRects().length === 0) continue;
      const ground = chain(el).reduceRight((under, top) => over(top, under), behind);
      const ink = over(rgba(getComputedStyle(el).color), ground);
      const [hi, lo] = [lum(ink), lum(ground)].toSorted((a, b) => b - a);
      lines.push({ text, contrast: ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05) });
    }
    return lines;
  }, FRAME);
}

async function expectAllLegible(page: Page) {
  const lines = await measureLines(page);
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.filter((line) => line.contrast < 3)).toEqual([]);
}

test("a receipt whose own dark styles darken only its backgrounds shows on a light sheet in the dark theme", async () => {
  const { page, close } = await openFixture("receipt-dark-mode-partial.eml", { theme: "dark" });
  expect(await frameScheme(page)).toBe("light");
  await expectAllLegible(page);
  const total = (await measureLines(page)).find((line) => line.text === "€8.15");
  expect(total?.contrast).toBeGreaterThan(15);
  await close();
});

test("the receipt shows as its sender drew it in the light theme, even when the system is dark", async () => {
  const { page, close } = await openFixture("receipt-dark-mode-partial.eml", {
    theme: "light",
    colorScheme: "dark",
  });
  expect(await frameScheme(page)).toBe("light");
  await expectAllLegible(page);
  await close();
});

test("a simple HTML email with no colours takes the dark theme, links included, and follows a theme change", async () => {
  const { page, close } = await openFixture("simple-html-no-colours.eml", {
    theme: "system",
    colorScheme: "light",
  });
  expect(await frameScheme(page)).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(() => page.locator(FRAME).getAttribute("data-scheme")).toBe("themed");
  await expectAllLegible(page);
  const colours = await page.evaluate((selector) => {
    const doc = document.querySelector<HTMLIFrameElement>(selector)?.contentDocument;
    const link = doc?.querySelector("a");
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement("span");
    document.body.append(probe);
    const resolve = (value: string) => {
      probe.style.color = value;
      return getComputedStyle(probe).color;
    };
    const result = {
      text: doc && getComputedStyle(doc.body).color,
      link: link && getComputedStyle(link).color,
      foreground: resolve(root.getPropertyValue("--foreground")),
      primary: resolve(root.getPropertyValue("--primary")),
    };
    probe.remove();
    return result;
  }, FRAME);
  expect(colours.text).toBe(colours.foreground);
  expect(colours.link).toBe(colours.primary);
  await close();
});

test("a newsletter that ships its own dark-mode styles shows them in the dark theme", async () => {
  const { page, close } = await openFixture("newsletter-dark-mode-styles.eml", { theme: "dark" });
  expect(await frameScheme(page)).toBe("dark");
  await expectAllLegible(page);
  const ground = await page.evaluate((selector) => {
    const doc = document.querySelector<HTMLIFrameElement>(selector)?.contentDocument;
    const wrap = doc?.querySelector(".wrap");
    return wrap && getComputedStyle(wrap).backgroundColor;
  }, FRAME);
  expect(ground).toBe("rgb(17, 24, 39)");
  await close();
});

test("an email that sets only a text colour, or only a background, stays on the light sheet", async () => {
  for (const name of ["html-text-colour-only.eml", "html-background-only.eml"]) {
    const { page, close } = await openFixture(name, { theme: "dark" });
    expect(await frameScheme(page)).toBe("light");
    await expectAllLegible(page);
    await close();
  }
});

test("a plain-text email reads in the theme's own text colour in the dark theme", async () => {
  const { page, close } = await openFixture("plain-text-notes.eml", { theme: "dark" });
  const reader = page.getByRole("region", { name: "Conversation" });
  const line = reader
    .getByText("Quick notes from Tuesday's call")
    .filter({ visible: true })
    .first();
  await line.waitFor();
  expect(await page.locator(FRAME).count()).toBe(0);
  const [ink, foreground] = await line.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue("--foreground");
    document.body.append(probe);
    const result = [getComputedStyle(el).color, getComputedStyle(probe).color];
    probe.remove();
    return result;
  });
  expect(ink).toBe(foreground);
  await close();
});
