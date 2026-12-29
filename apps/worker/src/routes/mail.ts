import {
  enqueueAction,
  forMember,
  forUser,
  LANES,
  listMemberMailboxes,
  resortThread,
  THREAD_VIEWS,
  threadActionTargets,
  type MailActionRequest,
  type MemberQueries,
} from "@omni/db";
import { threadLaneBodySchema, type ThreadLaneResponse } from "@omni/contracts";
import { addedParticipants, messageDisplay, opensFull, WARM_NEWEST } from "@omni/mail-core/display";
import { unsubscribeMethod } from "@omni/mail-core/unsubscribe";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { AppEnv } from "../context.ts";
import { pingMailService } from "../mail-service.ts";
import { announceToMember, fanOut } from "../realtime-announce.ts";
import { limitPerMember } from "../rate-limiter.ts";
import { smartSearch } from "../search.ts";
import { attachmentResponse } from "./assets.ts";
import {
  archiveThread,
  enqueuePerFolder as queuePerFolder,
  markAllRead,
  markRead,
  type ThreadWriter,
} from "../thread-writes.ts";
import { cursorParam, encodeCursor } from "../cursor.ts";
import { zValidator, idempotencyHeader } from "../validator.ts";
import { notFound } from "../errors.ts";

const cursorSchema = z.object({ t: z.iso.datetime(), id: z.string().min(1) });

const threadCursor = (thread: { lastMessageAt: Date; id: string }) =>
  encodeCursor({ t: thread.lastMessageAt.toISOString(), id: thread.id });

const cursorQuery = cursorParam(cursorSchema)
  .transform((parsed) => ({ lastMessageAt: new Date(parsed.t), id: parsed.id }))
  .optional();

const scopeParam = z.enum(["workspace", "all"]).default("workspace");

function reader(c: Context<AppEnv>) {
  return forMember(c.var.db, c.var.member.id);
}

const listOf = (max: number) =>
  z
    .string()
    .transform((value) => value.split(",").filter(Boolean))
    .pipe(z.array(z.string().min(1).max(320)).max(max))
    .optional();
const listParam = listOf(20);

const flag = z
  .enum(["true"])
  .transform(() => true)
  .optional();

const DAY_MS = 86_400_000;

const listQuery = z.object({
  scope: scopeParam,
  mailboxId: z.string().min(1).optional(),
  mailboxIds: listOf(200),
  lane: z.enum(LANES).optional(),
  label: z.string().min(1).max(64).optional(),
  labels: listParam,
  senders: listParam,
  unread: flag,
  hasAttachments: flag,
  after: z.iso
    .date()
    .transform((day) => new Date(day))
    .optional(),
  until: z.iso
    .date()
    .transform((day) => new Date(new Date(day).getTime() + DAY_MS))
    .optional(),
  view: z.enum(THREAD_VIEWS).default("inbox"),
  cursor: cursorQuery,
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

const readAllQuery = listQuery.omit({ cursor: true, limit: true });

const sendersQuery = z.object({
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const searchQuery = z.object({
  scope: scopeParam,
  q: z.string().trim().min(1).max(500),
  mailboxId: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const stateBody = z.object({ read: z.boolean() });

const threadQuery = z.object({ includeHtml: flag });

const MAX_INLINE_HTML_BYTES = 256 * 1024;
const MAX_TOTAL_INLINE_HTML_BYTES = 512 * 1024;

const moveBody = z.object({ destination: z.string().min(1).max(1000) });

/** Outbox keys are namespaced by member so one member's key can never reach another's action. */
export function outboxKey(c: Context<AppEnv>, key: string, ...parts: string[]) {
  return [c.var.member.id, key, ...parts].join(":");
}

export function pingLater(c: Context<AppEnv>) {
  c.executionCtx.waitUntil(pingMailService(c.var));
}

/** Tells everyone who can see the mailbox that the thread changed, after the response. */
export function announceThread(c: Context<AppEnv>, mailboxId: string, threadId: string) {
  c.executionCtx.waitUntil(
    fanOut(c.env, c.var.db, c.var.config, new Map([[mailboxId, new Set([threadId])]])),
  );
}

/** Tells this member's other devices that their state on the thread changed, after the response. */
export function announceOwnState(c: Context<AppEnv>, where: ActionMailbox, threadId: string) {
  c.executionCtx.waitUntil(
    announceToMember(c.env, { ...where, memberId: c.var.member.id, threadId }),
  );
}

/** Where an action runs: the mailbox it acts on and that mailbox's org. */
export interface ActionMailbox {
  orgId: string;
  mailboxId: string;
}

/** Queues one action for this member's request. A repeated idempotency key returns the first. */
export function enqueue(
  c: Context<AppEnv>,
  mailbox: ActionMailbox,
  request: MailActionRequest,
  idempotencyKey: string,
) {
  return enqueueAction(c.var.db, {
    orgId: mailbox.orgId,
    mailboxId: mailbox.mailboxId,
    memberId: c.var.member.id,
    requestId: c.var.requestId,
    idempotencyKey,
    ...request,
  });
}

/** Who a route's thread writes act as: this request's member. */
export function writerOf(c: Context<AppEnv>) {
  return {
    db: c.var.db,
    memberId: c.var.member.id,
    requestId: c.var.requestId,
  } satisfies ThreadWriter;
}

/**
 * Queues actions that each target one folder's copies, keyed by kind and folder so a retry under
 * the same idempotency key queues nothing new, and pings the mail service when any was queued.
 */
export async function enqueuePerFolder(
  c: Context<AppEnv>,
  mailbox: ActionMailbox,
  key: string,
  requests: Exclude<MailActionRequest, { kind: "send" | "forward_copy" }>[],
) {
  const actionIds = await queuePerFolder(writerOf(c), mailbox, key, requests);
  if (actionIds.length) pingLater(c);
  return actionIds;
}

type FullThread = NonNullable<Awaited<ReturnType<MemberQueries["getThread"]>>>;

function threadResponse(
  thread: FullThread,
  memberId: string,
  inlinedHtml?: ReadonlyMap<string, string>,
) {
  const self = thread.mailboxAddress.toLowerCase();
  const added = addedParticipants(thread.messages);
  return {
    ...thread,
    messages: thread.messages.map((row, i) => {
      const {
        r2Key: _raw,
        htmlR2Key,
        attachments,
        listUnsubscribe,
        listUnsubscribeOneClick,
        unsubscribed,
        ...message
      } = row;
      const fromTeam = message.fromAddress.toLowerCase() === self;
      const unsubscribe = fromTeam
        ? null
        : unsubscribeMethod(listUnsubscribe, listUnsubscribeOneClick);
      const html = inlinedHtml?.get(message.id);
      return {
        ...message,
        unsubscribe: unsubscribe && {
          kind: unsubscribe.kind,
          url: unsubscribe.kind === "link" ? unsubscribe.url : null,
          unsubscribed,
        },
        fromTeam,
        fromMe:
          fromTeam && (thread.mailboxKind === "personal" || message.sentByMemberId === memberId),
        display: messageDisplay(message.cleanText),
        hasHtml: htmlR2Key !== null,
        ...(html !== undefined ? { html } : {}),
        addedParticipants: added[i] ?? [],
        attachments: attachments.map(({ r2Key: _key, ...file }) => file),
      };
    }),
  };
}

async function inlineNewestHtml(bucket: R2Bucket, thread: FullThread) {
  const self = thread.mailboxAddress.toLowerCase();
  const candidates = thread.messages.slice(-WARM_NEWEST).filter(
    (message): message is typeof message & { htmlR2Key: string } =>
      message.htmlR2Key !== null &&
      opensFull({
        hasHtml: true,
        cleanText: message.cleanText,
        fromTeam: message.fromAddress.toLowerCase() === self,
        remoteImageCount: message.remoteImageCount,
      }),
  );
  if (candidates.length === 0) return undefined;
  const loaded = await Promise.all(
    candidates.map(async (message) => {
      const object = await bucket.get(message.htmlR2Key);
      if (!object) return null;
      if (object.size > MAX_INLINE_HTML_BYTES) {
        await object.body?.cancel();
        return null;
      }
      return { id: message.id, size: object.size, html: await object.text() };
    }),
  );
  const inlined = new Map<string, string>();
  let total = 0;
  for (let i = loaded.length - 1; i >= 0; i--) {
    const item = loaded[i];
    if (!item || total + item.size > MAX_TOTAL_INLINE_HTML_BYTES) continue;
    total += item.size;
    inlined.set(item.id, item.html);
  }
  return inlined;
}

export const mail = new Hono<AppEnv>()
  .get("/mailboxes", async (c) => {
    if (c.req.query("scope") === "all") {
      const reader = forUser(c.var.db, c.var.user.id, c.var.user.scopeOrgId);
      return c.json({ mailboxes: await reader.listMailboxes() });
    }
    return c.json({ mailboxes: await listMemberMailboxes(c.var.db, c.var.member.id) });
  })

  .get("/threads", zValidator("query", listQuery), async (c) => {
    const { cursor, scope: _scope, after, until, hasAttachments, ...query } = c.req.valid("query");
    const threads = await reader(c).listThreads({
      ...query,
      before: cursor,
      filters: { after, before: until, hasAttachments },
    });
    const last = threads.at(-1);
    return c.json({
      threads,
      nextCursor: last && threads.length === query.limit ? threadCursor(last) : null,
    });
  })

  .get("/threads/senders", zValidator("query", sendersQuery), async (c) => {
    const { q, limit } = c.req.valid("query");
    return c.json({ senders: await reader(c).listSenders({ q, limit }) });
  })

  .get("/threads/:id", zValidator("query", threadQuery), async (c) => {
    const thread = await forMember(c.var.db, c.var.member.id).getThread(c.req.param("id"));
    if (!thread) notFound();
    const html = c.req.valid("query").includeHtml
      ? await inlineNewestHtml(c.env.MAIL_BUCKET, thread)
      : undefined;
    return c.json(threadResponse(thread, c.var.member.id, html));
  })

  .get("/counts", zValidator("query", z.object({ scope: scopeParam })), async (c) => {
    return c.json({ counts: await reader(c).counts() });
  })

  .get("/actions/:id", async (c) => {
    const action = await forUser(c.var.db, c.var.user.id, c.var.user.scopeOrgId).getAction(
      c.req.param("id"),
    );
    if (!action) notFound();
    return c.json(action);
  })

  .get("/search", limitPerMember("search"), zValidator("query", searchQuery), async (c) => {
    const { q, scope: _scope, ...options } = c.req.valid("query");
    const { hits, ranking } = await smartSearch(reader(c), c.var.config, q, {
      ...options,
      log: c.var.log,
    });
    return c.json({
      results: hits.map(({ excerpt: _excerpt, score: _score, ...hit }) => hit),
      ranking,
    });
  })

  .get("/threads/:id/attachments/:attachmentId", async (c) => {
    const thread = await forMember(c.var.db, c.var.member.id).getThread(c.req.param("id"));
    const file = thread?.messages
      .flatMap((m) => m.attachments)
      .find((a) => a.id === c.req.param("attachmentId"));
    if (!file) notFound();
    const object = await c.env.MAIL_BUCKET.get(file.r2Key);
    if (!object) notFound();
    return attachmentResponse(object, file);
  })

  .patch(
    "/threads/:id/state",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    zValidator("json", stateBody),
    async (c) => {
      const { read } = c.req.valid("json");
      const key = c.req.valid("header")["idempotency-key"];
      const threadId = c.req.param("id");
      const marked = await markRead(writerOf(c), threadId, read, key);
      if (!marked) notFound();
      const { state, actionIds } = marked;
      if (actionIds.length) pingLater(c);
      announceOwnState(c, marked.where, threadId);
      return c.json({ state, actionIds });
    },
  )

  .post(
    "/threads/read",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    zValidator("query", readAllQuery),
    async (c) => {
      const { scope: _scope, after, until, hasAttachments, ...query } = c.req.valid("query");
      const filters = { after, before: until, hasAttachments };
      const unread = () => reader(c).listThreads({ ...query, unread: true, limit: 100, filters });
      const key = c.req.valid("header")["idempotency-key"];
      const { marked, more } = await markAllRead(writerOf(c), unread, key);
      if (marked.some(({ actionIds }) => actionIds.length)) pingLater(c);
      const byMailbox = Map.groupBy(marked, ({ where }) => where.mailboxId);
      for (const [mailboxId, rows] of byMailbox) {
        const threadId = rows.map((row) => row.threadId);
        c.executionCtx.waitUntil(
          announceToMember(c.env, {
            ...rows[0]!.where,
            mailboxId,
            memberId: c.var.member.id,
            threadId,
          }),
        );
      }
      return c.json({ threadIds: marked.map(({ threadId }) => threadId), more });
    },
  )

  .put(
    "/threads/:id/lane",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    zValidator("json", threadLaneBodySchema),
    async (c) => {
      const { lane } = c.req.valid("json");
      const key = c.req.valid("header")["idempotency-key"];
      const threadId = c.req.param("id");
      const filed = await resortThread(c.var.db, c.var.member.id, threadId, lane, key);
      if (!filed) notFound();
      if (filed.changed) announceThread(c, filed.mailboxId, threadId);
      return c.json({ triage: lane, changed: filed.changed } satisfies ThreadLaneResponse);
    },
  )

  .post(
    "/threads/:id/archive",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    async (c) => {
      const key = c.req.valid("header")["idempotency-key"];
      const threadId = c.req.param("id");
      const archived = await archiveThread(writerOf(c), threadId, key);
      if (!archived) notFound();
      const { actionIds } = archived;
      if (actionIds.length) pingLater(c);
      announceThread(c, archived.mailboxId, threadId);
      return c.json({ actionIds });
    },
  )

  .post(
    "/threads/:id/move",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    zValidator("json", moveBody),
    async (c) => {
      const key = c.req.valid("header")["idempotency-key"];
      const { destination } = c.req.valid("json");
      const found = await threadActionTargets(c.var.db, c.var.member.id, c.req.param("id"));
      if (!found) notFound();

      const actionIds = await enqueuePerFolder(
        c,
        found,
        key,
        found.targets
          .filter(({ folder }) => folder !== destination)
          .map(({ role: _role, ...target }) => ({
            kind: "move",
            payload: { ...target, destination },
          })),
      );
      return c.json({ actionIds });
    },
  );
