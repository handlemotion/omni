import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { signRequest, verifyRequest, type VerifyResult } from "@omni/crypto";
import {
  addLocation,
  createDb,
  createThread,
  ensurePersonalSpace,
  schema,
  upsertFolder,
  upsertMessage,
} from "@omni/db";
import { MAIL_EVENTS_PATH, type MailEventsBody } from "@omni/contracts";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { createTestHarness, unstable_startWorker } from "wrangler";
import { createMigratedDatabase } from "../../../packages/db/e2e/template.ts";
import { prebuiltWorkerDir } from "./global-setup.ts";

export const HMAC_SECRET = "e2e-hmac-secret-e2e-hmac-secret-e2e-hmac";
export const SYSTEM_MAIL_FROM = "no-reply@omni.test";
/** The web app's origin; browsers send it on every auth POST. */
export const WEB_ORIGIN = "http://localhost:5173";

/**
 * A realtime frame as `@omni/client` hands it to an app: the log's `seq` taken off, and nothing
 * for the `sync` that opens every socket. Tests of the log itself read raw frames.
 */
export function appFrame(data: unknown) {
  const frame = JSON.parse(String(data)) as Record<string, unknown>;
  if (frame.type === "sync") return undefined;
  delete frame.seq;
  return frame;
}

/** Adds the frame to `into` as an app would get it (`appFrame`), unless it is the `sync`. */
export function pushFrame<T>(into: T[], data: unknown) {
  const frame = appFrame(data);
  if (frame) into.push(frame as T);
}

const root = join(import.meta.dirname, "..");

function adminUrl() {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      "DATABASE_URL is not set; run `pnpm stack:up` and set it (see .dev.vars.example)",
    );
  return url;
}

/** A migrated database for one test file. */
export async function createTestDatabase() {
  const name = `omni_e2e_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const admin = postgres(adminUrl(), { max: 1, onnotice: () => {} });
  await createMigratedDatabase(admin, adminUrl(), name);
  const url = new URL(adminUrl());
  url.pathname = `/${name}`;
  const { db, close } = createDb(url.toString(), { onnotice: () => {} });
  return {
    db,
    url: url.toString(),
    teardown: async () => {
      await close();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDatabase>>["db"];

/** Records every request and checks its signature with the real verifier from `@omni/crypto`. */
export async function startMailServiceEndpoint(
  respond?: (request: {
    path: string;
    body: string;
  }) => { status: number; json: unknown } | Promise<{ status: number; json: unknown }>,
) {
  const requests: { method: string; path: string; body: string; verified: VerifyResult }[] = [];
  const waiters: (() => void)[] = [];
  const server = createServer(async (req: IncomingMessage, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks).toString("utf8");
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") headers.set(key, value);
    }
    const path = req.url ?? "/";
    const verified = await verifyRequest({
      secret: HMAC_SECRET,
      method: req.method ?? "GET",
      path,
      body,
      headers,
    });
    requests.push({ method: req.method ?? "GET", path, body, verified });
    const answer = verified.ok && respond ? await respond({ path, body }) : null;
    if (answer) {
      res
        .writeHead(answer.status, { "content-type": "application/json" })
        .end(JSON.stringify(answer.json));
    } else res.writeHead(verified.ok ? 202 : 401).end();
    waiters.splice(0).forEach((wake) => wake());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    async waitFor(count: number, timeoutMs = 10_000) {
      const deadline = Date.now() + timeoutMs;
      while (requests.length < count) {
        if (Date.now() > deadline)
          throw new Error(`expected ${count} requests, got ${requests.length}`);
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, 100);
        });
      }
      return requests;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The real Worker, bound to `databaseUrl` through Hyperdrive's local connection string. */
interface WorkerOptions {
  databaseUrl: string;
  mailServiceUrl: string;
  vars?: Record<string, string>;
  secrets?: Record<string, string>;
}

function workerVars(options: WorkerOptions) {
  return {
    BETTER_AUTH_URL: "http://localhost:8787",
    AUTH_TRUSTED_ORIGINS: WEB_ORIGIN,
    MAIL_SERVICE_URL: options.mailServiceUrl,
    SYSTEM_MAIL_FROM,
    SENTRY_DSN: "",
    ENVIRONMENT: "test",
    STRIPE_PRICE_MONTHLY: "",
    STRIPE_PRICE_YEARLY: "",
    STRIPE_PRICE_BUSINESS_MONTHLY: "",
    STRIPE_PRICE_BUSINESS_YEARLY: "",
    ...options.vars,
  };
}

const workerSecrets = {
  BETTER_AUTH_SECRET: "e2e-auth-secret-e2e-auth-secret-e2e-auth",
  MAIL_SERVICE_HMAC_SECRET: HMAC_SECRET,
  ANTHROPIC_API_KEY: "",
  GEMINI_API_KEY: "",
};

/** The real Worker, bound to `databaseUrl` through Hyperdrive's local connection string. */
export async function startWorker(options: WorkerOptions) {
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = options.databaseUrl;
  const server = createTestHarness({
    root,
    workers: [
      {
        configPath: "./wrangler.jsonc",
        prebuiltWorkerDir,
        vars: workerVars(options),
        secrets: { ...workerSecrets, ...options.secrets },
      },
    ],
  });
  const { url } = await server.listen();
  return { server, url };
}

/**
 * The Worker under `wrangler dev`'s own runtime, whose outbound fetch is workerd's network
 * stack. The test harness routes outbound fetch through Node's `fetch`, which follows redirects
 * even under `redirect: "manual"`; suites that check redirect handling need the real behavior.
 */
export async function startWorkerWithNetwork(options: WorkerOptions & { port?: number }) {
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE = options.databaseUrl;
  const worker = await unstable_startWorker({
    config: join(import.meta.dirname, "../wrangler.jsonc"),
    entrypoint: join(prebuiltWorkerDir, "index.js"),
    build: { bundle: false, custom: { command: "" } },
    bindings: Object.fromEntries([
      ...Object.entries(workerVars(options)).map(([k, value]) => [
        k,
        { type: "plain_text" as const, value },
      ]),
      ...Object.entries({ ...workerSecrets, ...options.secrets }).map(([k, value]) => [
        k,
        { type: "secret_text" as const, value },
      ]),
    ]),
    dev: {
      server: { hostname: "127.0.0.1", port: options.port ?? 0 },
      inspector: false,
      persist: false,
      watch: false,
      logLevel: "none",
    },
  });
  await worker.ready;
  return { url: await worker.url, close: () => worker.dispose() };
}

export async function createOrg(db: TestDb, slug: string) {
  const [org] = await db
    .insert(schema.organizations)
    .values({
      id: randomUUID(),
      name: slug,
      slug: `${slug}-${randomUUID()}`,
      createdAt: new Date(),
    })
    .returning();
  return org!;
}

export async function createMember(db: TestDb, orgId: string, email: string) {
  const [user] = await db
    .insert(schema.users)
    .values({ id: randomUUID(), name: email, email })
    .returning();
  const [member] = await db
    .insert(schema.members)
    .values({ id: randomUUID(), organizationId: orgId, userId: user!.id, createdAt: new Date() })
    .returning();
  return member!;
}

export async function createMailbox(
  db: TestDb,
  orgId: string,
  address: string,
  kind: "personal" | "shared" = "shared",
  provider: "purelymail" | "gmail" = "purelymail",
) {
  const [mailbox] = await db
    .insert(schema.mailboxes)
    .values({
      orgId,
      address,
      kind,
      provider,
      credentialsEnc: "not-a-real-ciphertext",
      status: "active",
    })
    .returning();
  return mailbox!;
}

export async function grant(db: TestDb, orgId: string, mailboxId: string, memberId: string) {
  await db.insert(schema.mailboxAccess).values({ orgId, mailboxId, memberId });
}

type Worker = { url: string | URL };
type Harnessed = Awaited<ReturnType<typeof startWorker>>;

/** One browser's cookies: what it sends, updated from every `Set-Cookie` it gets back. */
export class CookieJar {
  readonly cookies = new Map<string, string>();

  store(response: Response) {
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(";");
      const at = pair!.indexOf("=");
      const name = pair!.slice(0, at).trim();
      const value = pair!.slice(at + 1).trim();
      const expired = attributes.some((a) => /^\s*max-age=0\s*$/i.test(a));
      if (expired || value === "") this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }

  get header() {
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ");
  }
}

/** A same-origin auth call from the web app, carrying and updating the jar. */
export async function authPost(worker: Worker, jar: CookieJar, path: string, body: unknown) {
  return jar.store(
    await fetch(new URL(`/api/auth${path}`, worker.url), {
      method: "POST",
      headers: { "content-type": "application/json", origin: WEB_ORIGIN, cookie: jar.header },
      body: JSON.stringify(body),
    }),
  );
}

/** An invitation into the jar's active workspace, the way the web app sends one. */
export async function invite(
  worker: Worker,
  jar: CookieJar,
  body: { email: string; role?: "member" | "admin"; sharedInboxIds?: string[] },
) {
  return fetch(new URL("/api/workspace/invitations", worker.url), {
    method: "POST",
    headers: { "content-type": "application/json", origin: WEB_ORIGIN, cookie: jar.header },
    body: JSON.stringify(body),
  });
}

/**
 * `signIn` for someone who already has a Personal space, as every account made before Personal
 * spaces were made on demand does.
 */
export async function signInWithPersonalSpace(
  worker: Worker,
  db: TestDb,
  email: string,
  jar?: CookieJar,
) {
  const cookie = await signIn(worker, db, email, jar);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(sql`lower(${schema.users.email})`, email.toLowerCase()));
  if (!user) throw new Error(`no user signed in as ${email}`);
  await ensurePersonalSpace(db, user.id);
  return cookie;
}

/** Chooses "Just me", as onboarding does: makes the person's Personal space. Its id. */
export async function justMe(worker: Worker, jar: CookieJar) {
  const response = await fetch(new URL("/api/onboarding/personal", worker.url), {
    method: "POST",
    headers: { origin: WEB_ORIGIN, cookie: jar.header },
  });
  if (response.status !== 200) throw new Error(`just me: ${response.status}`);
  jar.store(response);
  return ((await response.json()) as { organization: { id: string } }).organization.id;
}

/**
 * The real email-OTP flow: request a 6-digit code, read it from the outbox, verify it. Returns the
 * cookie. With `jar`, verified in that browser (so its other sessions stay signed in).
 */
export async function signIn(worker: Worker, _db: TestDb, email: string, jar?: CookieJar) {
  const requested = await fetch(new URL("/api/auth/email-otp/send-verification-otp", worker.url), {
    method: "POST",
    headers: { "content-type": "application/json", origin: WEB_ORIGIN },
    body: JSON.stringify({ email, type: "sign-in" }),
  });
  if (requested.status !== 200) throw new Error(`email otp request failed: ${requested.status}`);
  const otp = (await sentMail(worker, email)).at(-1)?.text.match(/\b(\d{6})\b/)?.[1];
  if (!otp) throw new Error(`no sign-in code sent to ${email}`);
  const verified = await fetch(new URL("/api/auth/sign-in/email-otp", worker.url), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: WEB_ORIGIN,
      ...(jar ? { cookie: jar.header } : {}),
    },
    body: JSON.stringify({ email, otp }),
  });
  if (verified.status !== 200) throw new Error(`email otp verify failed: ${verified.status}`);
  jar?.store(verified);
  return verified.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

/** One email the Worker sent through its `EMAIL` binding. */
export interface SentMail {
  from: string;
  to: string[];
  subject: string;
  text: string;
  sentAt: string;
}

/**
 * Mail the Worker sent through its `EMAIL` binding, oldest first, optionally only to `to`. Under
 * the local runtime Email Sending sends nothing: it keeps each message, and wrangler's local
 * explorer API (served by the Worker's own dev server) lists them.
 */
export async function sentMail(worker: Worker, to?: string) {
  const api = (query: string) =>
    fetch(new URL(`/cdn-cgi/explorer/api/local/email/sending?${query}`, worker.url)).then(
      (r) => r.json() as Promise<{ result: unknown; result_info?: { cursor?: string } }>,
    );
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await api(`per_page=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const rows = page.result as { messageId: string; to: string[] }[];
    for (const row of rows) if (!to || row.to.includes(to)) ids.push(row.messageId);
    cursor = rows.length === 100 ? page.result_info?.cursor : undefined;
  } while (cursor);
  const mail = await Promise.all(
    ids.map(async (id) => (await api(`email_id=${encodeURIComponent(id)}`)).result as SentMail),
  );
  return mail.sort((a, b) => a.sentAt.localeCompare(b.sentAt)) satisfies SentMail[];
}

/** One message in an IMAP folder, threaded on its own, the way the mail service stores it. */
export async function seedMessage(
  db: TestDb,
  mailbox: { id: string; orgId: string },
  message: {
    subject: string;
    fromAddress: string;
    fromName?: string;
    to?: string[];
    folder?: string;
    uid: number;
    messageId?: string;
    threadId?: string;
    sentAt?: Date;
    text?: string;
  },
) {
  const folderPath = message.folder ?? "INBOX";
  const folder = await upsertFolder(db, {
    orgId: mailbox.orgId,
    mailboxId: mailbox.id,
    path: folderPath,
    role: folderPath === "INBOX" ? "inbox" : folderPath === "Sent" ? "sent" : "other",
    uidvalidity: 1_700_000_000,
    uidnext: 1000,
    highestModseq: null,
  });
  const sentAt = message.sentAt ?? new Date();
  const threadId =
    message.threadId ??
    (await createThread(db, {
      orgId: mailbox.orgId,
      mailboxId: mailbox.id,
      subjectKey: message.subject.toLowerCase(),
      lastMessageAt: sentAt,
    }));
  const stored = await upsertMessage(db, {
    orgId: mailbox.orgId,
    mailboxId: mailbox.id,
    threadId,
    folderId: folder.id,
    imapUid: message.uid,
    messageIdHeader: message.messageId ?? `<${randomUUID()}@omni.test>`,
    subject: message.subject,
    fromAddress: message.fromAddress,
    fromName: message.fromName ?? null,
    to: (message.to ?? []).map((address) => ({ name: null, address })),
    sentAt,
    cleanText: message.text ?? message.subject,
  });
  await addLocation(db, {
    orgId: mailbox.orgId,
    mailboxId: mailbox.id,
    folderId: folder.id,
    uid: message.uid,
    messageId: stored.id,
    flags: [],
    modseq: null,
  });
  return { threadId, messageId: stored.id, folder };
}

/** Calls `/internal/mail-events` the way the mail service does: signed, with a fresh nonce. */
export async function postMailEvents(
  worker: Worker,
  body: MailEventsBody | string,
  sign: { secret?: string; timestamp?: number; nonce?: string | null } = {},
) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const headers = await signRequest({
    secret: sign.secret ?? HMAC_SECRET,
    method: "POST",
    path: MAIL_EVENTS_PATH,
    body: text,
    timestamp: sign.timestamp,
    nonce: sign.nonce === null ? undefined : (sign.nonce ?? randomUUID().replaceAll("-", "")),
  });
  return fetch(new URL(MAIL_EVENTS_PATH, worker.url), {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: text,
  });
}

/** Parsed JSON log lines (`console.log(JSON.stringify(...))`) the Worker wrote so far. */
export function workerEvents(worker: Harnessed) {
  return worker.server.getLogs().flatMap((log) => {
    try {
      return [JSON.parse(log.message) as Record<string, unknown>];
    } catch {
      return [];
    }
  });
}

/**
 * Polls `check` until it returns a truthy value and returns that value. Throws once `timeoutMs`
 * has passed, with `detail()` appended to the error when given.
 */
export async function waitFor<T>(
  check: () => Promise<T | undefined | false> | T | undefined | false,
  timeoutMs = 15_000,
  { intervalMs = 200, detail }: { intervalMs?: number; detail?: () => string } = {},
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) {
      const extra = detail?.();
      throw new Error(`timed out after ${timeoutMs}ms${extra ? `; ${extra}` : ""}`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** Waits until the Worker has logged `count` events matching `match`. */
export async function waitForEvents(
  worker: Harnessed,
  match: (event: Record<string, unknown>) => boolean,
  count = 1,
  timeoutMs = 15_000,
) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = workerEvents(worker).filter(match);
    if (found.length >= count) return found;
    if (Date.now() > deadline) {
      throw new Error(`expected ${count} matching Worker events, saw ${found.length}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}
