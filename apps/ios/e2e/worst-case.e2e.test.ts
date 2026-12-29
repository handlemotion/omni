import { createDraft, createOrgWithOwner, schema } from "@omni/db";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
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
  WEB_ORIGIN,
} from "../../worker/e2e/support.ts";
import { lineFit, showsInFull, sidewaysInside, sidewaysOverflow } from "./layout.ts";
import { exportWebApp, openApp, serveWebApp } from "./web-app.ts";

const unbreakableAddress200 = (c: string) =>
  `${c.repeat(64)}@${c.repeat(60)}.${c.repeat(60)}.${c.repeat(8)}.test`;

const LONG = {
  sender:
    "Maximiliana Alejandra de la Santísima Trinidad Fernández-Würtemberg y Montenegro-Castellanos, Head of Global Partnerships",
  address: unbreakableAddress200("a"),
  subject:
    "Re: Fwd: Re: Final final version of the Q3 2026 partnership agreement between Very Long Holdings International and the Consolidated Amalgamated Widget Manufacturers of the Northern Hemisphere, with every redline accepted and the signature pages attached",
  draft: "Plans for the spring",
  url: `https://docs.example.test/${"shared-drive-folder-".repeat(12)}document?id=${"0123456789abcdef".repeat(6)}`,
  attachments: Array.from(
    { length: 12 },
    (_, n) =>
      `${n + 1}_Q3_2026_partnership_agreement_final_final_v12_signed_by_every_party_and_countersigned.pdf`,
  ),
};

const TODAYS_TIME = /^\d{1,2}:\d{2}\s?[AP]M$/;

interface Seeded {
  threadId: string;
  plainThreadId: string;
}

type Clamp = [text: string | RegExp, lines: number];

const SCREENS: {
  name: string;
  path: (s: Seeded) => string;
  shows: string;
  clamped?: Clamp[];
  inFull?: string[];
}[] = [
  {
    name: "Mail inbox",
    path: () => "/mail",
    shows: LONG.sender,
    clamped: [
      [LONG.sender, 1],
      [LONG.address, 1],
      [LONG.subject, 1],
      [TODAYS_TIME, 1],
    ],
  },
  {
    name: "Mail thread",
    path: (s) => `/mail/thread/${s.threadId}`,
    shows: LONG.subject,
    clamped: [...LONG.attachments.map((name) => [name, 1] satisfies Clamp), [TODAYS_TIME, 1]],
    inFull: [LONG.subject],
  },
  { name: "Mail trash, empty", path: () => "/mail?page=trash", shows: "Trash is empty" },
  { name: "Mail compose", path: () => "/mail/compose", shows: "Cc/Bcc" },
  {
    name: "Mail reply",
    path: (s) => `/mail/compose?threadId=${s.threadId}`,
    shows: LONG.sender,
    clamped: [[LONG.sender, 1]],
  },
  {
    name: "Mail reply to an unbreakable address",
    path: (s) => `/mail/compose?threadId=${s.plainThreadId}`,
    shows: LONG.address,
    clamped: [[LONG.address, 1]],
  },
];

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let app: Awaited<ReturnType<typeof serveWebApp>>;
let browser: Browser;
let context: BrowserContext;
let seeded: Seeded;

beforeAll(async () => {
  app = await serveWebApp();
  const exported = exportWebApp(app.origin);
  database = await createTestDatabase();
  mailService = await startMailServiceEndpoint();
  worker = await startWorkerWithNetwork({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    vars: { BETTER_AUTH_URL: app.origin, AUTH_TRUSTED_ORIGINS: `${WEB_ORIGIN},${app.origin}` },
  });
  app.proxyTo(worker.url);
  const { cookie, workspaceId, ...rest } = await seed();
  seeded = rest;
  await exported;
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
  context = await openApp(browser, app, cookie, workspaceId);
}, 300_000);

afterAll(async () => {
  await context?.close();
  await browser?.close();
  await worker?.close();
  await mailService?.close();
  await app?.close();
  await database?.teardown();
});

async function seed() {
  const { db } = database;
  const system = await createOrg(db, "system");
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  const email = "ana@worst.test";
  const acme = await createOrgWithOwner(db, {
    name: "Acme",
    slug: "worst-acme",
    ownerEmail: email,
  });
  const box = await createMailbox(db, acme.orgId, email, "personal");
  await grant(db, acme.orgId, box.id, acme.memberId);
  const long = await seedMessage(db, box, {
    subject: LONG.subject,
    fromAddress: "maximiliana@partners.test",
    fromName: LONG.sender,
    uid: 1,
    sentAt: new Date(),
    text: `Please sign here: ${LONG.url} and send the copies to ${LONG.address} before Friday.`,
  });
  await db.insert(schema.attachments).values(
    LONG.attachments.map((filename, n) => ({
      orgId: acme.orgId,
      messageId: long.messageId,
      filename,
      mimeType: "application/pdf",
      size: 1024 * (n + 1),
      r2Key: `${acme.orgId}/${box.id}/att/${n}`,
    })),
  );
  const plain = await seedMessage(db, box, {
    subject: "No name, no spaces",
    fromAddress: LONG.address,
    uid: 2,
    sentAt: new Date(Date.now() - 1000),
    text: LONG.url,
  });

  await createDraft(db, acme.memberId, {
    mailboxId: box.id,
    kind: "new",
    to: [{ name: null, address: "bea@partners.test" }],
    subject: LONG.draft,
    bodyText: "Half a thought",
  });

  const cookie = await signIn(worker, db, email);
  return {
    cookie,
    workspaceId: acme.orgId,
    threadId: long.threadId,
    plainThreadId: plain.threadId,
  };
}

async function open(path: string, shows: string) {
  const page = await context.newPage();
  await page.goto(new URL(path, app.origin).toString());
  await page.getByText(shows, { exact: true }).first().waitFor({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  return page satisfies Page;
}

test.for(SCREENS)("$name: nothing runs past the screen's sides", async (screen) => {
  const page = await open(screen.path(seeded), screen.shows);
  try {
    const layout = await page.evaluate(sidewaysOverflow, 0.5);
    expect(
      layout.offenders,
      `${screen.name}: elements past the viewport (${layout.viewport}px)`,
    ).toEqual([]);
    expect(layout.scrollWidth, `${screen.name}: document scrolls sideways`).toBeLessThanOrEqual(
      layout.viewport,
    );
  } finally {
    await page.close();
  }
});

test.for(SCREENS.filter((screen) => screen.clamped))(
  "$name: row text stays within its lines and ends in an ellipsis when cut",
  async (screen) => {
    const page = await open(screen.path(seeded), screen.shows);
    try {
      const problems: unknown[] = [];
      for (const [text, lines] of screen.clamped ?? []) {
        const found = page.getByText(text, { exact: true });
        const label = String(text).slice(0, 40);
        if (!(await found.count())) problems.push({ text: label, found: 0 });
        for (const element of await found.all()) {
          const fit = await element.evaluate(lineFit);
          const cut = fit.spills || fit.hiddenBelow;
          if (fit.lines > lines || (cut && !fit.ellipsis))
            problems.push({
              text: label,
              allowed: lines,
              shown: await element.textContent(),
              ...fit,
            });
        }
      }
      expect(
        problems,
        `${screen.name}: text that runs over its lines or is cut without an ellipsis`,
      ).toEqual([]);
    } finally {
      await page.close();
    }
  },
);

test("the inbox row with the longest sender keeps its time inside the row", async () => {
  const page = await open("/mail", LONG.sender);
  try {
    const row = page
      .getByRole("link")
      .or(page.getByRole("button"))
      .filter({ hasText: LONG.sender });
    const time = row.getByText(TODAYS_TIME);
    await time.waitFor();
    const fit = await time.evaluate(sidewaysInside, await row.elementHandle());
    expect(fit, "the time is pushed out of the row").toMatchObject({ inside: true });
  } finally {
    await page.close();
  }
});

const STEPS = 12;

const finger = async (page: Page, x: number, y: number) => {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: at, y }],
    });
  let now = x;
  await send("touchStart", x);
  return {
    drag: async (by: number) => {
      const from = now;
      for (let step = 1; step <= STEPS; step++) {
        now = from + (by * step) / STEPS;
        await send("touchMove", now);
      }
    },
    lift: () => send("touchEnd", now),
  };
};

const middleOf = async (page: Page, text: string) => {
  const box = await page.getByText(text, { exact: true }).first().boundingBox();
  if (!box) throw new Error(`"${text.slice(0, 40)}" is not on the page`);
  return box.y + box.height / 2;
};

const view = (title: string) => new RegExp(`^${title}(, \\d+)?$`);
const opened = (page: Page, title: string) =>
  page.getByRole("tab", { name: view(title), selected: true }).waitFor();
const pick = (page: Page, title: string) => page.getByRole("tab", { name: view(title) }).click();
const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).last().click();

test("the line's views and the menu's links each open their mail", async () => {
  const page = await open("/mail", LONG.sender);
  try {
    for (const name of ["Unread", "Drafts"]) {
      await pick(page, name);
      await opened(page, name);
    }
    await page.getByText(LONG.draft, { exact: true }).waitFor();
    for (const [name, holds] of [
      ["Sent", "Nothing sent yet"],
      ["Trash", "Trash is empty"],
    ] as const) {
      await press(page, "Menu");
      await press(page, name);
      await opened(page, name);
      await page.getByText(holds, { exact: true }).waitFor();
      await page.getByRole("button", { name: "Close menu" }).waitFor({ state: "detached" });
    }
    expect(new URL(page.url()).searchParams.get("page")).toBe("trash");
  } finally {
    await page.close();
  }
});

test("a swipe across an email moves to the next view and back, and leaves the email alone", async () => {
  const page = await open("/mail", LONG.sender);
  try {
    const y = await middleOf(page, "No name, no spaces");
    const on = await finger(page, 340, y);
    await on.drag(-300);
    await on.lift();
    await opened(page, "Needs reply");
    const back = await finger(page, 40, y);
    await back.drag(300);
    await back.lift();
    await opened(page, "Inbox");
    expect(new URL(page.url()).pathname).toBe("/mail");
    await page.getByText(LONG.sender, { exact: true }).first().waitFor();
  } finally {
    await page.close();
  }
});

test("a draft opens with what it holds, and sending it takes it out of Drafts", async () => {
  const page = await open("/mail?page=drafts", LONG.draft);
  try {
    await page.getByText(LONG.draft, { exact: true }).dispatchEvent("click");
    const body = page.getByRole("textbox", { name: "Message" });
    await expect.poll(() => body.inputValue()).toBe("Half a thought");
    await body.fill("Half a thought, finished");
    await press(page, "Send");
    await page.getByText("No drafts", { exact: true }).waitFor();
    const actions = await database.db.select().from(schema.mailActions);
    const queued = actions.find((action) => action.kind === "send");
    expect(queued?.payload).toMatchObject({ text: "Half a thought, finished" });
  } finally {
    await page.close();
  }
});

test("a conversation opens, and is marked read, while the phone wrongly says it is offline", async () => {
  const page = await open("/mail?page=trash", "Trash is empty");
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.overrideNetworkState", {
      offline: true,
      latency: 0,
      downloadThroughput: -1,
      uploadThroughput: -1,
    });
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    let failedOnce = false;
    await page.route("**/api/threads**", async (route) => {
      if (
        !failedOnce &&
        route.request().method() === "GET" &&
        route.request().url().includes(`/api/threads/${seeded.plainThreadId}`)
      ) {
        failedOnce = true;
        await route.fulfill({ status: 503, contentType: "application/json", body: "{}" });
        return;
      }
      await route.continue();
    });
    const read = page.waitForResponse(
      (response) => response.request().method() === "PATCH" && response.url().endsWith("/state"),
    );
    read.catch(() => undefined);
    await press(page, "Menu");
    await press(page, "Inbox");
    await page
      .getByText("No name, no spaces", { exact: true })
      .first()
      .waitFor({ timeout: 10_000 });
    await page.getByText("No name, no spaces", { exact: true }).first().dispatchEvent("click");
    await page.getByText(LONG.url, { exact: true }).last().waitFor({ timeout: 10_000 });
    expect(failedOnce).toBe(true);
    expect((await read).ok()).toBe(true);
  } finally {
    await page.close();
  }
});

test("visible inbox conversations warm ahead of a tap and open without refetching on mark-read", async () => {
  await database.db.delete(schema.threadState);
  const page = await context.newPage();
  try {
    const warmed = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        response.url().includes(`/api/threads/${seeded.threadId}`) &&
        response.url().includes("includeHtml=true") &&
        response.ok(),
    );
    await page.goto(`${app.origin}/mail`, { waitUntil: "domcontentloaded" });
    await page.getByText(LONG.sender, { exact: true }).first().waitFor({ timeout: 10_000 });
    await warmed;

    let fetchesAfterWarm = 0;
    page.on("request", (request) => {
      if (request.method() === "GET" && request.url().includes(`/api/threads/${seeded.threadId}`)) {
        fetchesAfterWarm += 1;
      }
    });
    const read = page.waitForResponse(
      (response) => response.request().method() === "PATCH" && response.url().endsWith("/state"),
    );
    const counts = page.waitForResponse(
      (response) => response.request().method() === "GET" && response.url().includes("/api/counts"),
    );
    await page.getByText(LONG.subject, { exact: true }).first().dispatchEvent("click");
    const firstAttachment = LONG.attachments[0] ?? "";
    await page.getByText(firstAttachment, { exact: true }).first().waitFor({ timeout: 5_000 });
    expect((await read).ok()).toBe(true);
    expect((await counts).ok()).toBe(true);
    expect(fetchesAfterWarm).toBe(0);
  } finally {
    await page.close();
  }
});

function effectiveOpacity(el: Element) {
  let value = 1;
  for (let node: Element | null = el; node; node = node.parentElement) {
    value *= Number.parseFloat(getComputedStyle(node).opacity);
  }
  return value;
}

test("a swipe inside an open conversation moves to the next email and back", async () => {
  await database.db.delete(schema.threadState);
  const page = await open("/mail", LONG.sender);
  try {
    await page.getByText(LONG.subject, { exact: true }).first().dispatchEvent("click");
    const firstAttachment = LONG.attachments[0] ?? "";
    await page.getByText(firstAttachment, { exact: true }).first().waitFor({ timeout: 10_000 });
    const nextHeading = page.getByRole("heading", { name: "No name, no spaces", exact: true });
    const on = await finger(page, 340, 420);
    await on.drag(-300);
    await on.lift();
    await expect
      .poll(async () => {
        const box = await nextHeading.boundingBox();
        return box ? box.x >= 0 && box.x < 390 : false;
      })
      .toBe(true);
    const back = await finger(page, 40, 420);
    await back.drag(300);
    await back.lift();
    const firstHeading = page.getByRole("heading", { name: LONG.subject, exact: true });
    await expect
      .poll(async () => {
        const box = await firstHeading.boundingBox();
        return box ? box.x >= 0 && box.x < 390 : false;
      })
      .toBe(true);
  } finally {
    await page.close();
  }
});

test("scrolling down an open conversation collapses its title between Back and More", async () => {
  const page = await open(`/mail/thread/${seeded.threadId}`, LONG.subject);
  try {
    const titles = page.getByText(LONG.subject, { exact: true });
    await expect.poll(() => titles.count()).toBe(2);
    const compact = titles.last();
    await expect.poll(() => compact.evaluate(effectiveOpacity)).toBeCloseTo(0, 1);

    await page.evaluate(() => {
      for (const el of document.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        if (
          (style.overflowY === "auto" || style.overflowY === "scroll") &&
          el.scrollHeight > el.clientHeight
        ) {
          el.scrollTop = 400;
          el.dispatchEvent(new Event("scroll"));
          break;
        }
      }
    });

    await expect.poll(() => compact.evaluate(effectiveOpacity)).toBeGreaterThan(0.95);
    const backBox = await page.getByRole("button", { name: "Back", exact: true }).boundingBox();
    const moreBox = await page.getByRole("button", { name: "More", exact: true }).boundingBox();
    const titleBox = await compact.boundingBox();
    expect(backBox).not.toBeNull();
    expect(moreBox).not.toBeNull();
    expect(titleBox).not.toBeNull();
    expect(titleBox?.x ?? -1).toBeGreaterThanOrEqual((backBox?.x ?? 0) + (backBox?.width ?? 0));
    expect((titleBox?.x ?? 9999) + (titleBox?.width ?? 0)).toBeLessThanOrEqual(
      (moreBox?.x ?? 0) + 1,
    );
  } finally {
    await page.close();
  }
});

test("a link to a page the app no longer has opens the inbox", async () => {
  const page = await open("/drive", LONG.sender);
  try {
    expect(new URL(page.url()).pathname).toBe("/mail");
  } finally {
    await page.close();
  }
});

test.for(SCREENS.filter((screen) => screen.inFull))(
  "$name: names and subjects show in full, wrapped",
  async (screen) => {
    const page = await open(screen.path(seeded), screen.shows);
    try {
      for (const text of screen.inFull ?? []) {
        const element = page.getByText(text, { exact: true }).first();
        const shown = await element.evaluate(showsInFull);
        expect(shown.text).toBe(text);
        expect(shown.scrollHeight, `lines hidden below "${text.slice(0, 40)}"`).toBeLessThanOrEqual(
          shown.clientHeight + 1,
        );
        expect(shown.scrollWidth, `"${text.slice(0, 40)}" is cut at its side`).toBeLessThanOrEqual(
          shown.clientWidth + 1,
        );
      }
    } finally {
      await page.close();
    }
  },
);

test.for(SCREENS.filter((screen) => screen.name.endsWith("empty")))(
  "$name: an empty list says so",
  async (screen) => {
    const page = await open(screen.path(seeded), screen.shows);
    try {
      await expect.poll(() => page.getByText(screen.shows, { exact: true }).isVisible()).toBe(true);
    } finally {
      await page.close();
    }
  },
);
