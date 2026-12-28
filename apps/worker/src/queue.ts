import * as Sentry from "@sentry/cloudflare";
import {
  createGeminiClient,
  shouldMarkSpam,
  STALE_AFTER_DAYS,
  triage,
  triageByRule,
  triageInputFor,
  type GeminiClient,
} from "@omni/ai";
import {
  addAiLabels,
  addAiUsage,
  labelsForAi,
  loadThreadForAi,
  markTriagePaused,
  newArrivalPreviews,
  recordDeadLetter,
  saveTriage,
  threadSpamTargets,
  type Db,
} from "@omni/db";
import { Effect } from "effect";
import { gateTriage, inGoodStanding } from "./billing.ts";
import { loadConfig, type Config } from "./env.ts";
import {
  attempt,
  type JobError,
  Permanent,
  Retryable,
  retryTransient,
  scopedDb,
} from "./job-effects.ts";
import { createLogger, type Logger } from "./log.ts";
import { pingMailService } from "./mail-service.ts";
import { fanOut } from "./realtime-announce.ts";
import { archiveAsSpam } from "./thread-writes.ts";

/**
 * Ids only, never mail content. `orgId`, `jobId` and `requestId` (the request that queued it)
 * are absent from jobs queued before they existed.
 */
export type AiJob = {
  kind: "thread";
  threadId: string;
  mailboxId: string;
  orgId?: string;
  jobId?: string;
  requestId?: string;
  /** Judge the thread again though its latest message was judged before (`recheckLanes`). */
  recheck?: boolean;
  /** Fresh inbox arrival waiting on Decision 2 before sending push / desktop alerts. */
  notifyMessageId?: string;
};

// WARNING: must match `max_retries` of the `omni-ai` consumer in wrangler.jsonc.
const AI_QUEUE_MAX_RETRIES = 5;

const DAY_MS = 86_400_000;
/** How long an AI filing under Needs reply or Awaiting reply stands before it is judged again. */
export const RECHECK_AFTER_MS = 2 * DAY_MS;

const BATCH_START_BUDGET_MS = 10 * 60 * 1000;

/** A job of another kind, from a module: settles its own message, and says what it spent on AI. */
type ModuleJob = { kind: string; orgId: string };
export type ModuleConsumer = (
  run: { env: Env; db: Db; config: Config; queue: string },
  message: Message<ModuleJob>,
  maxRetries: number,
) => Promise<{ usage: { tokensIn: number; tokensOut: number } } | void>;

/**
 * One handler for both queues the Worker consumes: AI jobs, and their dead-letter queue (by
 * convention the source queue's name plus `-dlq`).
 */
export async function consumeQueue(
  batch: MessageBatch<AiJob | ModuleJob>,
  env: Env,
  consumers: Record<string, ModuleConsumer> = {},
) {
  if (batch.queue.endsWith("-dlq")) return consumeDeadLetters(batch as MessageBatch<AiJob>, env);
  return consumeAiQueue(batch, env, consumers);
}

/**
 * A job that used up its retries lands here. Recorded in `dead_letters` (listed with failed
 * outbox actions by `pnpm --filter @omni/mail dead-letters`) and acked. The consumer's last attempt
 * usually recorded it already, with its error; this catches jobs whose consumer died mid-run.
 */
export async function consumeDeadLetters(batch: MessageBatch<AiJob>, env: Env) {
  const source = batch.queue.slice(0, -"-dlq".length);
  await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* scopedDb(env);
      yield* Effect.forEach(
        batch.messages,
        (message) => recordFromDeadLetterQueue(db, batch.queue, source, message),
        { concurrency: 1, discard: true },
      );
    }).pipe(Effect.scoped),
  );
}

function recordFromDeadLetterQueue(db: Db, queue: string, source: string, message: Message<AiJob>) {
  const job = message.body;
  const log = jobLogger(queue, job);
  const record = attempt("record_dead_letter", () =>
    recordDeadLetter(db, {
      ...deadLetterOf(source, message),
      error: null,
    }),
  );
  return record.pipe(
    retryTransient,
    Effect.match({
      onSuccess: (recorded) => {
        log.error("queue.dead_letter", {
          jobId: job.jobId ?? message.id,
          threadId: job.threadId,
          recorded,
        });
        message.ack();
      },
      onFailure: (failure) => {
        log.error("queue.dead_letter_not_recorded", {
          error: failure.cause,
          threadId: job.threadId,
        });
        message.retry({ delaySeconds: 60 });
      },
    }),
  ) satisfies Effect.Effect<void>;
}

/**
 * `superseded`: a newer message arrived mid-job; that message's own job files the thread.
 * `changed`: mail was merged in or pruned while the model ran, so the done marker was not set; the job
 *   runs again on the thread as it is now.
 * `triage_paused`: the workspace used its monthly allowance; the thread records until when.
 * `billing_inactive`: no plan in good standing, so no AI at all.
 */
export type AiJobOutcome =
  | "missing"
  | "triage_paused"
  | "billing_inactive"
  | "done_already"
  | "no_model"
  | "superseded"
  | "changed"
  | "triaged";

interface AiRun {
  env: Env;
  db: Db;
  config: Config;
  models: { triage: GeminiClient | null };
  queue: string;
}

/**
 * Each message is settled on its own: acked, retried later, or dead-lettered. A retryable failure
 * (a Hyperdrive blip, a model overload, a timeout) is retried by Queues with a growing delay and
 * dead-lettered after `AI_QUEUE_MAX_RETRIES`; a permanent one (a malformed job, a request the
 * provider refuses) is recorded as a dead letter at once, since no retry can fix it.
 */
export async function consumeAiQueue(
  batch: MessageBatch<AiJob | ModuleJob>,
  env: Env,
  consumers: Record<string, ModuleConsumer> = {},
) {
  const config = loadConfig(env);
  const models = {
    triage: config.GEMINI_API_KEY
      ? createGeminiClient({
          apiKey: config.GEMINI_API_KEY,
          model: config.GEMINI_MODEL,
          baseUrl: config.GEMINI_API_URL,
        })
      : null,
  };
  await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* scopedDb(env);
      const run: AiRun = { env, db, config, models, queue: batch.queue };
      const started = Date.now();
      yield* Effect.forEach(
        batch.messages,
        (message) =>
          Date.now() - started >= BATCH_START_BUDGET_MS
            ? Effect.sync(() => message.retry({ delaySeconds: 5 }))
            : consumerOf(consumers, message)
              ? Effect.promise(() =>
                  consumeModuleMessage(run, consumers, message as Message<ModuleJob>),
                )
              : consumeAiMessage(run, message as Message<AiJob>),
        { concurrency: 1, discard: true },
      );
    }).pipe(Effect.scoped),
  );
}

const consumerOf = (
  consumers: Record<string, ModuleConsumer>,
  message: Message<AiJob | ModuleJob>,
) =>
  message.body?.kind && message.body.kind !== "thread" ? consumers[message.body.kind] : undefined;

async function consumeModuleMessage(
  run: AiRun,
  consumers: Record<string, ModuleConsumer>,
  message: Message<ModuleJob>,
) {
  const consume = consumers[message.body.kind];
  if (!consume) return message.ack();
  const spent = await consume(run, message, AI_QUEUE_MAX_RETRIES);
  const usage = spent?.usage;
  if (usage && (usage.tokensIn || usage.tokensOut)) {
    await addAiUsage(run.db, message.body.orgId, new Date().toISOString().slice(0, 10), usage);
  }
}

function consumeAiMessage(run: AiRun, message: Message<AiJob>) {
  const log = jobLogger(run.queue, message.body);
  const started = Date.now();
  return processAiJob(run, message.body).pipe(
    Effect.catchDefect((cause) => Effect.fail(new Retryable({ step: "job", cause }))),
    Effect.matchEffect({
      onSuccess: (outcome) => Effect.sync(() => settle(message, outcome, log, started)),
      onFailure: (failure) => settleFailure(run, message, failure, log, started),
    }),
  ) satisfies Effect.Effect<void>;
}

async function arrivalOptions(db: Db, mailboxId: string, messageId: string) {
  const previews = await newArrivalPreviews(db, [messageId]);
  const arrived = new Map(
    [...previews.entries()].map(([id, items]) => [id, new Set(items.map((item) => item.threadId))]),
  );
  const hasArrival = (previews.get(mailboxId)?.length ?? 0) > 0;
  return hasArrival ? { push: new Set([mailboxId]), arrived, previews } : {};
}

function processAiJob(run: AiRun, job: AiJob) {
  const { env, db, config, models } = run;
  return Effect.gen(function* () {
    if (typeof job?.threadId !== "string" || typeof job.mailboxId !== "string") {
      return yield* new Permanent({ step: "validate", cause: new Error("malformed AI job") });
    }
    const { outcome, movedToSpam, spam } = yield* attempt("triage", () =>
      Sentry.withScope((scope) => {
        if (job.requestId) scope.setTag("request_id", job.requestId);
        return runAiJob(db, models, config, job);
      }),
    ).pipe(retryTransient);
    if (movedToSpam) {
      const log = jobLogger(run.queue, job);
      yield* attempt("ping_mail", () =>
        pingMailService({ config, log, requestId: job.requestId ?? crypto.randomUUID() }),
      ).pipe(retryTransient);
    }
    const shouldPushArrival =
      Boolean(job.notifyMessageId) &&
      !job.recheck &&
      ((outcome === "triaged" && !spam) ||
        outcome === "triage_paused" ||
        outcome === "billing_inactive" ||
        outcome === "no_model");
    if (outcome === "triaged" || outcome === "triage_paused" || shouldPushArrival) {
      const changes = new Map([[job.mailboxId, new Set([job.threadId])]]);
      yield* attempt("fan_out", async () => {
        const extra = shouldPushArrival
          ? await arrivalOptions(db, job.mailboxId, job.notifyMessageId!)
          : {};
        await fanOut(env, db, config, changes, extra);
      }).pipe(retryTransient);
    }
    return outcome;
  }) satisfies Effect.Effect<AiJobOutcome, JobError>;
}

function settle(message: Message<AiJob>, outcome: AiJobOutcome, log: Logger, started: number) {
  const { threadId } = message.body;
  log.info("ai.job", { threadId, outcome, durationMs: Date.now() - started });
  if (outcome === "changed") message.retry({ delaySeconds: 5 });
  else message.ack();
}

const settleFailure: (
  run: AiRun,
  message: Message<AiJob>,
  failure: JobError,
  log: Logger,
  started: number,
) => Effect.Effect<void> = (run, message, failure, log, started) => {
  const permanent = failure instanceof Permanent;
  const fields = {
    threadId: message.body?.threadId,
    jobId: message.body?.jobId ?? message.id,
    attempts: message.attempts,
    error: failure.cause,
    step: failure.step,
    permanent,
    durationMs: Date.now() - started,
  };
  const retry = () =>
    message.retry({ delaySeconds: Math.min(30 * 2 ** (message.attempts - 1), 600) });
  if (!permanent && message.attempts <= AI_QUEUE_MAX_RETRIES) {
    return Effect.sync(() => {
      log.warn("ai.job_failed", fields);
      retry();
    });
  }
  log.error("ai.job_dead", fields);
  const error = failure.cause instanceof Error ? failure.cause.message : String(failure.cause);
  return attempt("record_dead_letter", () =>
    recordDeadLetter(run.db, { ...deadLetterOf(run.queue, message), error }),
  ).pipe(
    retryTransient,
    Effect.match({
      onSuccess: () => (permanent ? message.ack() : retry()),
      onFailure: (recordFailure) => {
        log.error("ai.dead_letter_not_recorded", { error: recordFailure.cause });
        retry();
      },
    }),
  );
};

function deadLetterOf(queue: string, message: Message<AiJob>) {
  const job = message.body;
  return {
    orgId: job?.orgId ?? null,
    threadId: job?.threadId,
    queue,
    jobId: job?.jobId ?? message.id,
    job: { ...job },
    attempts: message.attempts,
    requestId: job?.requestId ?? null,
  };
}

function jobLogger(queue: string, job: AiJob | undefined) {
  return createLogger({
    component: "queue",
    queue,
    requestId: job?.requestId,
    orgId: job?.orgId,
  });
}

type AiThread = NonNullable<Awaited<ReturnType<typeof loadThreadForAi>>>;
type AiMessage = AiThread["messages"][number];

async function modelGate(db: Db, config: Config, thread: AiThread, messageId: string) {
  const gate = await gateTriage(db, config, { orgId: thread.orgId, messageId });
  if (gate.run) return null;
  if (gate.reason !== "allowance_reached") return "billing_inactive" satisfies AiJobOutcome;
  await markTriagePaused(db, thread.id, gate.until);
  return "triage_paused" satisfies AiJobOutcome;
}

type TriageRun = { db: Db; models: { triage: GeminiClient | null }; config: Config };

async function judge(
  { db, models }: TriageRun,
  thread: AiThread,
  input: Parameters<typeof triage>[1],
  options: { withLabels?: boolean } = {},
) {
  const labels = options.withLabels ? await labelsForAi(db, thread) : undefined;
  return triage(models.triage!, labels?.length ? { ...input, labels } : input);
}

async function fileThread(
  db: Db,
  thread: AiThread,
  latest: AiMessage,
  result: Awaited<ReturnType<typeof triage>>,
  options: { allowSpamMove: boolean; requestId?: string },
) {
  return db.transaction(async (tx) => {
    await addAiUsage(tx, thread.orgId, new Date().toISOString().slice(0, 10), result.usage);
    const saved = await saveTriage(tx, thread.id, {
      bucket: result.view,
      confidence: result.confidence,
      messageId: latest.id,
      ...(result.verificationCode !== undefined
        ? { verificationCode: result.verificationCode }
        : {}),
    });
    if (!saved) return { saved: false, movedToSpam: false };
    if (!result.spam) await addAiLabels(tx, thread.id, result.labelIds ?? []);
    let movedToSpam = false;
    if (options.allowSpamMove && thread.triageSource !== "person" && shouldMarkSpam(result)) {
      const targets = await threadSpamTargets(tx, thread.id);
      const actionIds = await archiveAsSpam(
        { db: tx, memberId: null, requestId: options.requestId ?? null },
        { orgId: thread.orgId, mailboxId: thread.mailboxId },
        thread.id,
        latest.id,
        targets,
      );
      movedToSpam = actionIds.length > 0;
    }
    return { saved: true, movedToSpam };
  });
}

const jobResult = (outcome: AiJobOutcome, movedToSpam = false, spam = false) => ({
  outcome,
  movedToSpam,
  spam,
});

async function triageLatest(
  run: TriageRun,
  thread: AiThread,
  latest: AiMessage,
  requestId?: string,
) {
  const { db, config, models } = run;
  const enabled = Boolean(models.triage);
  const input = triageInputFor(thread.messages, (message) => message.fromUs, {
    selfAddresses: thread.selfAddresses,
  });
  const byRule = triageByRule(input);
  if (enabled && !byRule) {
    const stopped = await modelGate(db, config, thread, latest.id);
    if (stopped) return jobResult(stopped);
  }
  const result = byRule ?? (enabled ? await judge(run, thread, input, { withLabels: true }) : null);
  if (!result) return { triaged: false, movedToSpam: false, spam: false };
  const allowSpamMove = !input.latestFromUs && !input.repliedBefore;
  const filed = await fileThread(db, thread, latest, result, { allowSpamMove, requestId });
  if (!filed.saved) return jobResult("superseded");
  return { triaged: true, movedToSpam: filed.movedToSpam, spam: result.spam };
}

const OUT_OF_LANE = {
  view: null,
  spam: false,
  confidence: 1,
  source: "rule",
  usage: { tokensIn: 0, tokensOut: 0 },
} as const;

async function recheckThread(
  run: TriageRun,
  thread: AiThread,
  latest: AiMessage,
  requestId?: string,
) {
  const { db, config, models } = run;
  const due = !thread.triageCheckedAt || Date.now() - +thread.triageCheckedAt >= RECHECK_AFTER_MS;
  const inLane = thread.triage === "needs_reply" || thread.triage === "waiting_on_them";
  if (!due || !inLane || thread.triageSource !== "ai") return jobResult("done_already");
  const now = new Date();
  const quietDays = Math.max(0, Math.floor((now.getTime() - +latest.sentAt) / DAY_MS));
  const input = triageInputFor(thread.messages, (message) => message.fromUs, {
    selfAddresses: thread.selfAddresses,
    now,
  });
  let result = quietDays >= STALE_AFTER_DAYS ? OUT_OF_LANE : triageByRule(input);
  if (!result) {
    if (!models.triage) return jobResult("no_model");
    if (!(await inGoodStanding(db, config, thread.orgId))) return jobResult("billing_inactive");
    result = await judge(run, thread, { ...input, quietDays }, { withLabels: false });
  }
  const filed = await fileThread(db, thread, latest, result, {
    allowSpamMove: !input.latestFromUs && !input.repliedBefore,
    requestId,
  });
  return jobResult(filed.saved ? "triaged" : "superseded", filed.movedToSpam, result.spam);
}

async function runAiJob(
  db: Db,
  models: { triage: GeminiClient | null },
  config: Config,
  job: AiJob,
) {
  const thread = await loadThreadForAi(db, job.threadId);
  const latest = thread?.messages.at(-1);
  if (!thread || !latest) return jobResult("missing");
  if (job.recheck) return recheckThread({ db, models, config }, thread, latest, job.requestId);
  if (thread.triageMessageId === latest.id) return jobResult("done_already");

  const step = await triageLatest({ db, models, config }, thread, latest, job.requestId);
  if ("outcome" in step) return jobResult(step.outcome, step.movedToSpam, step.spam);
  if (!step.triaged) return jobResult("no_model");
  return jobResult("triaged", step.movedToSpam, step.spam);
}
