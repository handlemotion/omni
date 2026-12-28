import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createOrgWithOwner, ensurePersonalSpace, schema } from "@omni/db";
import { eq } from "drizzle-orm";
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "playwright-core";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";
import {
  createMailbox,
  createOrg,
  createTestDatabase,
  grant,
  postMailEvents,
  seedMessage,
  signIn,
  startMailServiceEndpoint,
  startWorkerWithNetwork,
  SYSTEM_MAIL_FROM,
  type TestDb,
} from "../../worker/e2e/support.ts";

const place = (url: URL | string) => `/${new URL(url).pathname.split("/").slice(2).join("/")}`;

const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
  "base64",
);

let database: Awaited<ReturnType<typeof createTestDatabase>>;
let db: TestDb;
let mailService: Awaited<ReturnType<typeof startMailServiceEndpoint>>;
let worker: Awaited<ReturnType<typeof startWorkerWithNetwork>>;
let pictures: Server;
let pictureOrigin: string;
let browser: Browser;
let context: BrowserContext | undefined;

beforeAll(async () => {
  database = await createTestDatabase();
  db = database.db;
  mailService = await startMailServiceEndpoint();
  pictures = createServer((_req, res) =>
    res.writeHead(200, { "content-type": "image/png" }).end(PICTURE),
  );
  await new Promise<void>((resolve) => pictures.listen(0, "127.0.0.1", resolve));
  pictureOrigin = `http://127.0.0.1:${(pictures.address() as AddressInfo).port}`;
  const port = await freePort();
  worker = await startWorkerWithNetwork({
    databaseUrl: database.url,
    mailServiceUrl: mailService.url,
    port,
    vars: {
      BETTER_AUTH_URL: `http://127.0.0.1:${port}`,
      IMAGE_PROXY_TEST_ALLOW_ORIGIN: pictureOrigin,
    },
  });
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));
});

afterAll(async () => {
  await browser?.close();
  await worker?.close();
  await mailService?.close();
  await new Promise((resolve) => pictures?.close(resolve));
  await database?.teardown();
});

afterEach(async () => {
  await context?.close();
  context = undefined;
});

async function ana(slug: string) {
  const system = await createOrg(db, `${slug}-system`);
  await createMailbox(db, system.id, SYSTEM_MAIL_FROM);
  const email = `ana@${slug}.test`;
  const acme = await createOrgWithOwner(db, {
    name: "Acme",
    slug: `${slug}-acme`,
    ownerEmail: email,
  });
  const beta = await createOrgWithOwner(db, {
    name: "Beta",
    slug: `${slug}-beta`,
    ownerEmail: email,
  });
  await db
    .update(schema.users)
    .set({ name: "Ana Lima", image: `${pictureOrigin}/ana.png` })
    .where(eq(schema.users.id, acme.userId));
  const boxes = {
    acme: await createMailbox(db, acme.orgId, email, "personal"),
    support: await createMailbox(db, acme.orgId, `support@${slug}.test`),
    beta: await createMailbox(db, beta.orgId, `ana@beta-${slug}.test`, "personal"),
    hello: await createMailbox(db, beta.orgId, `hello@beta-${slug}.test`),
  };
  await grant(db, acme.orgId, boxes.acme.id, acme.memberId);
  await grant(db, acme.orgId, boxes.support.id, acme.memberId);
  await grant(db, beta.orgId, boxes.beta.id, beta.memberId);
  await grant(db, beta.orgId, boxes.hello.id, beta.memberId);
  await seedMessage(db, boxes.support, {
    subject: "Hello from Acme",
    fromAddress: "x@y.test",
    uid: 1,
  });
  const betaHello = await seedMessage(db, boxes.hello, {
    subject: "Hello from Beta",
    fromAddress: "x@y.test",
    uid: 1,
  });
  await seedMessage(db, boxes.hello, { subject: "Beta again", fromAddress: "x@y.test", uid: 2 });
  return { email, acme, beta, boxes, betaHello };
}

async function openInbox(email: string, beforeLoad?: (page: Page) => Promise<void>) {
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
  await beforeLoad?.(page);
  await page.goto(new URL("/inbox", origin).toString());
  await page.getByRole("link", { name: /^Inbox/ }).waitFor();
  return page satisfies Page;
}

test("the Inbox shows every mailbox's mail, each row marked with its mailbox, and no switcher", async () => {
  const { email, boxes } = await ana("every");
  await seedMessage(db, boxes.acme, {
    subject: "Hello to Ana",
    fromAddress: "x@y.test",
    uid: 1,
  });
  const page = await openInbox(email);
  const rowOf = (subject: string) => page.getByRole("row").filter({ hasText: subject });
  await rowOf("Hello from Acme").getByLabel("In support@every.test").waitFor();
  await rowOf("Hello to Ana").getByLabel(`In ${email}`).waitFor();
  expect(await page.getByRole("button", { name: /^Switch mailbox/ }).count()).toBe(0);
});

test("the Inbox shows only the active workspace's mail", async () => {
  const { email } = await ana("isolate");
  const page = await openInbox(email);
  await page.getByRole("row").filter({ hasText: "Hello from Acme" }).waitFor();
  expect(await page.getByRole("row").filter({ hasText: "Beta" }).count()).toBe(0);
  await page.getByRole("link", { name: "Unread 1", exact: true }).waitFor();

  await page.getByRole("button", { name: "Switch workspace, currently Acme" }).click();
  await page.getByRole("menuitem", { name: "Beta" }).click();
  await page.getByRole("button", { name: "Switch workspace, currently Beta" }).waitFor();
  await page.getByRole("row").filter({ hasText: "Hello from Beta" }).waitFor();
  await page.getByRole("row").filter({ hasText: "Beta again" }).waitFor();
  expect(await page.getByRole("row").filter({ hasText: "Acme" }).count()).toBe(0);
  await page.getByRole("link", { name: "Unread 2", exact: true }).waitFor();
});

test("a thread opens in a panel beside the list, which narrows to the left and still opens other rows", async () => {
  const { email, boxes } = await ana("wide");
  await seedMessage(db, boxes.acme, { subject: "Hello to Ana", fromAddress: "x@y.test", uid: 1 });
  const page = await openInbox(email);
  await page.keyboard.press("Escape");
  const row = page.getByRole("row").filter({ hasText: "Hello from Acme" });
  await row.waitFor();
  const list = page.getByRole("grid");
  const width = async (locator: typeof row) => (await locator.boundingBox())?.width ?? 0;
  const INSET = 10;
  const viewport = page.viewportSize()?.width ?? 0;
  const gap = async () => {
    const box = await row.boundingBox();
    return viewport - INSET - (box ? box.x + box.width : 0);
  };
  await expect.poll(async () => Math.abs(await gap())).toBeLessThan(2);
  expect(Math.abs((await width(list)) - (await width(row)) - 2 * INSET)).toBeLessThan(2);

  const listBox = await list.boundingBox();
  await row.click();
  await page.waitForURL((url) => place(url).startsWith("/mail/inbox/"));
  await page.getByRole("button", { name: "Reply", exact: true }).last().waitFor();
  const reader = page.getByRole("region", { name: "Conversation" });
  const open = await reader.boundingBox();
  expect(open).toBeTruthy();
  expect(listBox).toBeTruthy();
  expect(open?.x ?? 0).toBeGreaterThan(viewport / 3);
  expect((open?.x ?? 0) + (open?.width ?? 0)).toBeLessThan(viewport);
  expect(open?.height ?? 0).toBeGreaterThan((listBox?.height ?? 0) - 80);
  await expect
    .poll(async () => {
      const box = await row.boundingBox();
      return box ? box.x + box.width : Infinity;
    })
    .toBeLessThanOrEqual((open?.x ?? 0) + 1);

  await page
    .getByRole("row")
    .filter({ hasText: "Hello to Ana" })
    .click({ position: { x: 60, y: 20 } });
  await reader.getByRole("heading", { name: "Hello to Ana" }).waitFor();

  await reader.getByRole("button", { name: "Close" }).click();
  await page.waitForURL((url) => place(url) === "/mail/inbox");
  await expect.poll(async () => Math.abs(await gap())).toBeLessThan(2);

  await page.getByRole("button", { name: "Compose" }).click();
  const compose = page.getByRole("dialog", { name: "New email" });
  await compose.waitFor();
  await compose.getByRole("button", { name: "Discard" }).click();
  await compose.waitFor({ state: "detached" });
});

const isAbove = async (a: Locator, b: Locator) =>
  (await a.boundingBox())!.y < (await b.boundingBox())!.y;

test("the Unread tab lists unread mail only, and the email opened from it keeps its place to step on from", async () => {
  const { email, boxes } = await ana("unread");
  for (const [uid, subject] of [
    [1, "First new"],
    [2, "Second new"],
  ] as const)
    await seedMessage(db, boxes.acme, { subject, fromAddress: "x@y.test", uid });
  const page = await openInbox(email);
  const row = (subject: string) => page.getByRole("row").filter({ hasText: subject });
  const reader = page.getByRole("region", { name: "Conversation" });
  const read = async (subject: string) => {
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH" && r.ok());
    await row(subject).click({ position: { x: 60, y: 20 } });
    await reader.getByRole("heading", { name: subject }).waitFor();
    await saved;
  };
  await read("Hello from Acme");
  await page.getByRole("link", { name: "Unread 2", exact: true }).click();
  await row("Hello from Acme").waitFor({ state: "detached" });
  await row("Second new").waitFor();
  expect(await reader.count()).toBe(0);

  await read("Second new");
  const reloaded = page.waitForResponse((r) => r.url().includes("unread=true") && r.ok());
  await page.clock.setFixedTime(Date.now() + 60_000);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await (await reloaded).finished();
  await row("Second new").waitFor();
  await page.keyboard.press(
    (await row("First new").count()) && (await isAbove(row("Second new"), row("First new")))
      ? "j"
      : "k",
  );
  await reader.getByRole("heading", { name: "First new" }).waitFor();
});

test("picking an account in the top bar shows only its mail, keeps it on reload, and All accounts restores the rest", async () => {
  const { email, boxes } = await ana("accounts");
  await seedMessage(db, boxes.acme, { subject: "Hello to Ana", fromAddress: "x@y.test", uid: 1 });
  const page = await openInbox(email);
  const support = page.getByRole("row").filter({ hasText: "Hello from Acme" });
  const own = page.getByRole("row").filter({ hasText: "Hello to Ana" });
  await support.waitFor();
  await own.waitFor();
  await page.getByRole("button", { name: "Accounts, 2 accounts shown" }).click();
  await page.getByRole("grid", { name: "Accounts" }).getByText(email).click();
  await page.getByRole("button", { name: "Accounts, 1 account shown" }).waitFor();
  await support.waitFor({ state: "detached" });
  await own.waitFor();
  await page.getByRole("link", { name: "Unread 1", exact: true }).waitFor();

  await page.reload();
  await own.waitFor();
  expect(await support.count()).toBe(0);

  await page.getByRole("button", { name: "Accounts, 1 account shown" }).click();
  await page.getByRole("grid", { name: "Accounts" }).getByText("All accounts").click();
  await page.getByRole("button", { name: "Accounts, 2 accounts shown" }).waitFor();
  await support.waitFor();
  await own.waitFor();
  await page.getByRole("link", { name: "Unread 2", exact: true }).waitFor();
});

test("switching workspace keeps the list on screen", async () => {
  const { email, acme, beta } = await ana("lists");
  const page = await openInbox(email);
  await page.getByRole("link", { name: "Sent", exact: true }).click();
  await page.waitForURL((url) => url.pathname === `/${acme.slug}/mail/sent`);
  await page.getByRole("button", { name: "Switch workspace, currently Acme" }).click();
  await page.getByRole("menuitem", { name: "Beta" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(`/${beta.slug}/mail/sent`);
});

test("old links to Drive, Calendar, Meetings and Notifications land on the Inbox", async () => {
  const { email, acme } = await ana("retired");
  const page = await openInbox(email);
  for (const old of ["files", "calendar", "meetings", "notifications"]) {
    await page.goto(new URL(`/${acme.slug}/${old}`, String(worker.url)).toString());
    await page.getByRole("row").filter({ hasText: "Hello from Acme" }).waitFor();
    expect(place(page.url())).toBe("/mail/inbox");
  }
});

test("a thread from another workspace, opened by link, moves to its workspace and shows new mail live", async () => {
  const { email, boxes, beta, betaHello } = await ana("live");
  const page = await openInbox(email);
  await page.keyboard.press("Escape");
  await page.goto(new URL(`/inbox/${betaHello.threadId}`, String(worker.url)).toString());
  await page.getByRole("heading", { name: "Hello from Beta" }).waitFor();
  await page.getByRole("button", { name: "Switch workspace, currently Beta" }).waitFor();
  expect(new URL(page.url()).pathname).toBe(`/${beta.slug}/mail/inbox/${betaHello.threadId}`);
  expect(await page.getByRole("row").filter({ hasText: "Acme" }).count()).toBe(0);

  const reply = await seedMessage(db, boxes.hello, {
    subject: "Re: Hello from Beta",
    fromAddress: "x@y.test",
    uid: 3,
    threadId: betaHello.threadId,
    text: "A reply that arrives while the thread is open",
  });
  await expect
    .poll(
      async () => {
        const response = await postMailEvents(worker, {
          events: [
            {
              type: "message.created",
              folderRole: "inbox",
              orgId: boxes.hello.orgId,
              mailboxId: boxes.hello.id,
              threadId: betaHello.threadId,
              messageId: reply.messageId,
            },
          ],
        });
        expect(response.status).toBe(202);
        return page.getByText("A reply that arrives while the thread is open").count();
      },
      { timeout: 10_000, interval: 500 },
    )
    .toBeGreaterThan(0);
});

test("a send from another workspace's address hears its failure after the dialog closes and a workspace switch", async () => {
  const { email, beta, boxes } = await ana("sendfail");
  await ensurePersonalSpace(db, beta.userId);
  const page = await openInbox(email);
  await page.keyboard.press("Escape");
  const betaSockets = watchSockets(page, beta.orgId);
  await sendNewMail(page, boxes.hello.address);
  await page.getByRole("button", { name: "Switch workspace, currently Acme" }).click();
  await page.getByRole("menuitem", { name: /(?:'s|^Personal) Workspace$/ }).click();
  await page.getByRole("button", { name: /^Switch workspace, currently .*Workspace$/ }).waitFor();

  const action = await sentFrom(boxes.hello.id);
  const failure = {
    type: "action.failed" as const,
    orgId: beta.orgId,
    mailboxId: boxes.hello.id,
    actionId: action.id,
    memberId: beta.memberId,
    error: "550 mailbox unavailable",
  };
  await expect
    .poll(
      async () => {
        expect((await postMailEvents(worker, { events: [failure] })).status).toBe(202);
        return betaSockets.some((socket) => socket.frames.some((f) => f.includes(action.id)));
      },
      { timeout: 10_000, interval: 500 },
    )
    .toBe(true);
  await expect.poll(() => betaSockets.every((socket) => socket.closed())).toBe(true);
});

test("a send from another workspace's address that goes out closes that workspace's socket", async () => {
  const { email, beta, boxes } = await ana("sendok");
  const page = await openInbox(email);
  await page.keyboard.press("Escape");
  const betaSockets = watchSockets(page, beta.orgId);
  await sendNewMail(page, boxes.hello.address);
  await betaSockets.opened;
  const action = await sentFrom(boxes.hello.id);
  await db
    .update(schema.mailActions)
    .set({ status: "done" })
    .where(eq(schema.mailActions.id, action.id));
  await expect
    .poll(() => betaSockets.every((socket) => socket.closed()), { timeout: 15_000 })
    .toBe(true);
  await page.getByRole("button", { name: "Switch workspace, currently Acme" }).waitFor();
});

test("a reply from another workspace that fails after its socket closed shows as not sent", async () => {
  const { email, beta, boxes, betaHello } = await ana("late");
  let pings: Pings | undefined;
  const page = await openInbox(email, (p) => {
    pings = trackPings(p);
    return p.clock.install();
  });
  await page.keyboard.press("Escape");
  const betaSockets = watchSockets(page, beta.orgId);

  await page.goto(new URL(`/inbox/${betaHello.threadId}`, String(worker.url)).toString());
  await page.getByRole("heading", { name: "Hello from Beta" }).waitFor();
  await page.getByRole("button", { name: "Switch workspace, currently Beta" }).waitFor();
  await page.getByRole("button", { name: "Reply", exact: true }).last().click();
  await page.getByRole("textbox", { name: "Reply" }).fill("On my way");
  await page.getByRole("button", { name: "Send", exact: true }).last().click();
  const action = await expect
    .poll(async () => (await sentFrom(boxes.hello.id).catch(() => null))?.id ?? "")
    .not.toBe("")
    .then(() => sentFrom(boxes.hello.id));

  await page.getByRole("button", { name: "Switch workspace, currently Beta" }).click();
  await page.getByRole("menuitem", { name: "Acme" }).click();
  await page.getByRole("button", { name: "Switch workspace, currently Acme" }).waitFor();
  await passTime(page, pings!, 130_000);
  await expect.poll(() => betaSockets.every((socket) => socket.closed())).toBe(true);

  await db
    .update(schema.mailActions)
    .set({ status: "failed", lastError: "550 mailbox unavailable" })
    .where(eq(schema.mailActions.id, action.id));
  await passTime(page, pings!, 65_000);

  await page.goBack();
  await page.waitForURL((url) => place(url).startsWith("/mail/inbox/"));
  await page.getByText("Not sent: 550 mailbox unavailable").waitFor({ timeout: 10_000 });
});

type Pings = ReturnType<typeof trackPings>;

function trackPings(page: Page) {
  const sockets = new Set<{ unanswered: number; closed: boolean }>();
  const waiters = new Set<() => void>();
  const changed = () => {
    for (const waiter of waiters) waiter();
  };
  page.on("websocket", (ws) => {
    const socket = { unanswered: 0, closed: false };
    sockets.add(socket);
    ws.on("framesent", (frame) => {
      if (frame.payload === "ping") socket.unanswered++;
    });
    ws.on("framereceived", (frame) => {
      if (frame.payload !== "pong") return;
      socket.unanswered = 0;
      changed();
    });
    ws.on("close", () => {
      socket.closed = true;
      changed();
    });
  });
  return {
    async answered() {
      const done = Promise.withResolvers<void>();
      const check = () =>
        [...sockets].every((s) => s.closed || s.unanswered === 0) && done.resolve();
      waiters.add(check);
      check();
      await done.promise.finally(() => waiters.delete(check));
    },
  };
}

async function passTime(page: Page, pings: Pings, ms: number) {
  for (let passed = 0; passed < ms; passed += 5_000) {
    await page.clock.runFor(5_000);
    await pings.answered();
  }
}

function watchSockets(page: Page, orgId: string) {
  const sockets: { frames: string[]; closed: () => boolean }[] = [];
  const first = Promise.withResolvers<void>();
  page.on("websocket", (socket) => {
    if (!socket.url().includes(`org=${orgId}`)) return;
    const frames: string[] = [];
    let closed = false;
    socket.on("framereceived", (frame) => frames.push(String(frame.payload)));
    socket.on("close", () => (closed = true));
    sockets.push({ frames, closed: () => closed });
    first.resolve();
  });
  return Object.assign(sockets, { opened: first.promise });
}

async function sendNewMail(page: Page, address: string) {
  await page.getByRole("button", { name: "Compose" }).click();
  const dialog = page.getByRole("dialog", { name: "New email" });
  await dialog.getByRole("button", { name: /^From / }).click();
  await page
    .getByRole("menuitemradio", { name: address })
    .or(page.getByRole("menuitem", { name: address }))
    .click();
  await dialog.getByRole("button", { name: `From ${address}` }).waitFor();
  await dialog.getByRole("combobox", { name: "To" }).fill("client@example.test");
  await dialog.getByRole("combobox", { name: "To" }).press("Enter");
  await dialog.getByRole("textbox", { name: "Subject" }).fill("From another workspace");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
}

async function sentFrom(mailboxId: string) {
  const [action] = await db
    .select({ id: schema.mailActions.id })
    .from(schema.mailActions)
    .where(eq(schema.mailActions.mailboxId, mailboxId));
  if (!action) throw new Error("no send queued");
  return action;
}

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

test("opening a workspace still being set up shows its own setup, however slow its activation", async () => {
  const { email, acme, beta } = await ana("unfinished");
  const page = await openInbox(email);
  await page.keyboard.press("Escape");
  const trigger = page.getByRole("button", { name: /^Switch workspace, currently / });
  const current = (await trigger.getAttribute("aria-label"))?.endsWith("Acme") ? acme : beta;
  const other = current === acme ? beta : acme;
  await db
    .insert(schema.orgSetup)
    .values({ orgId: other.orgId, step: "created" })
    .onConflictDoUpdate({ target: schema.orgSetup.orgId, set: { step: "created" } });
  await page.reload();
  await page.route("**/api/auth/organization/set-active", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  const onboarding = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/onboarding" &&
      !response.request().headers()["omni-workspace"],
  );
  await trigger.click();
  await page.getByRole("menuitem", { name: other === beta ? "Beta" : "Acme" }).click();
  await page.waitForURL((url) => url.pathname === "/onboarding");
  const status = (await (await onboarding).json()) as { organization: { id: string } | null };
  expect(status.organization?.id).toBe(other.orgId);
});
