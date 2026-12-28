import { createGeminiClient, judgeLabelBackfill } from "@omni/ai";
import {
  addAiLabelToThreads,
  getLabelForBackfill,
  indexParticipants,
  listThreadsToRecheck,
  threadsForLabelBackfill,
  type Db,
} from "@omni/db";
import { Effect } from "effect";
import { inGoodStanding } from "../billing.ts";
import { attempt, Permanent, retried, retryTransient, runJob, scopedDb } from "../job-effects.ts";
import { createLogger, type Logger } from "../log.ts";
import { RECHECK_AFTER_MS, type AiJob, type ModuleConsumer } from "../queue.ts";
import { announceToMember } from "../realtime-announce.ts";
import { cleanupExpiredUploads } from "../uploads.ts";

const BACKFILL_MAX_BATCHES = 20;
const BACKFILL_BUDGET_MS = 20_000;

const QUEUE_BATCH_MAX = 100;
const RECHECK_MAX_THREADS = 5_000;

const LABEL_BACKFILL_LIMIT = 200;
const LABEL_BACKFILL_BATCH = 100;

export interface LabelBackfillJob {
  kind: "label_backfill";
  orgId: string;
  memberId: string;
  labelId: string;
  jobId?: string;
  requestId?: string;
}

/**
 * Indexes `thread_participants` for messages stored without them: mail
 * from before the table, or from an older mail service mid-deploy. Batches until one finds
 * nothing, `BACKFILL_MAX_BATCHES` ran or the budget is spent; each batch is retried on a blip.
 * `now` is for tests: the backfill leaves messages younger than `PARTICIPANT_SETTLE_MS` alone.
 */
export function backfillParticipants(db: Db, log: Logger, now?: Date) {
  return Effect.gen(function* () {
    const deadline = Date.now() + BACKFILL_BUDGET_MS;
    const total = { batches: 0, messages: 0, participants: 0 };
    while (total.batches < BACKFILL_MAX_BATCHES && Date.now() < deadline) {
      const batch = yield* retried("index_participants", () => indexParticipants(db, { now }));
      total.batches++;
      total.messages += batch.messages;
      total.participants += batch.participants;
      if (batch.messages === 0) break;
    }
    if (total.messages > 0) log.info("mail.participants_indexed", total);
    return total;
  });
}

/**
 * Mail's every-minute work: the participant backfill.
 */
export function mailMinute(env: Env) {
  const log = createLogger({ component: "mail", requestId: crypto.randomUUID() });
  return runJob(
    Effect.gen(function* () {
      const db = yield* scopedDb(env);
      yield* backfillParticipants(db, log);
    }),
  );
}

async function recheckLanes(env: Env) {
  const requestId = crypto.randomUUID();
  const log = createLogger({ component: "mail", requestId });
  await runJob(
    Effect.gen(function* () {
      const db = yield* scopedDb(env);
      const before = new Date(Date.now() - RECHECK_AFTER_MS);
      const due = yield* retried("list_rechecks", () =>
        listThreadsToRecheck(db, { before, limit: RECHECK_MAX_THREADS }),
      );
      const jobs = due.map((thread) => ({
        body: {
          kind: "thread",
          ...thread,
          jobId: crypto.randomUUID(),
          requestId,
          recheck: true,
        } satisfies AiJob,
      }));
      for (let i = 0; i < jobs.length; i += QUEUE_BATCH_MAX) {
        yield* retried("queue_rechecks", () =>
          env.AI_QUEUE.sendBatch(jobs.slice(i, i + QUEUE_BATCH_MAX)),
        );
      }
      log.info("mail.lanes_rechecked", { queued: jobs.length });
    }),
  );
}

/** Mail's daily work: expired uploads and the re-check of reply lanes. */
export async function mailDaily(env: Env) {
  const results = await Promise.allSettled([cleanupExpiredUploads(env), recheckLanes(env)]);
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
}

/**
 * Backfills one custom view over the member's newest eligible threads in parallel Decision 2
 * batches, applies matching labels (skipping dismissed ones), and announces live updates.
 */
export const consumeLabelBackfill: ModuleConsumer = async (run, message, maxRetries) => {
  const job = message.body as unknown as LabelBackfillJob;
  const log = createLogger({
    component: "mail",
    queue: run.queue,
    requestId: job?.requestId,
    orgId: job?.orgId,
  });
  const started = Date.now();
  if (
    typeof job?.orgId !== "string" ||
    typeof job?.memberId !== "string" ||
    typeof job?.labelId !== "string"
  ) {
    log.warn("mail.label_backfill_malformed", { jobId: job?.jobId ?? message.id });
    message.ack();
    return;
  }
  if (!run.config.GEMINI_API_KEY) {
    message.ack();
    return;
  }

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const label = yield* retried("load_label", () =>
        getLabelForBackfill(run.db, job.memberId, job.labelId),
      );
      if (!label) return { status: "missing" as const, tokensIn: 0, tokensOut: 0, added: 0 };
      const standing = yield* retried("billing", () =>
        inGoodStanding(run.db, run.config, label.orgId),
      );
      if (!standing) {
        return { status: "billing_inactive" as const, tokensIn: 0, tokensOut: 0, added: 0 };
      }
      const candidates = yield* retried("load_candidates", () =>
        threadsForLabelBackfill(run.db, job.memberId, label.id, { limit: LABEL_BACKFILL_LIMIT }),
      );
      if (candidates.length === 0) {
        return { status: "empty" as const, tokensIn: 0, tokensOut: 0, added: 0 };
      }
      const client = createGeminiClient({
        apiKey: run.config.GEMINI_API_KEY!,
        model: run.config.GEMINI_MODEL,
        baseUrl: run.config.GEMINI_API_URL,
      });
      const now = new Date();
      let tokensIn = 0;
      let tokensOut = 0;
      const matchedIds: string[] = [];
      for (let i = 0; i < candidates.length; i += LABEL_BACKFILL_BATCH) {
        const batch = candidates.slice(i, i + LABEL_BACKFILL_BATCH);
        const judged = yield* attempt("judge_backfill", () =>
          judgeLabelBackfill(client, label, batch, { now }),
        ).pipe(retryTransient);
        tokensIn += judged.usage.tokensIn;
        tokensOut += judged.usage.tokensOut;
        matchedIds.push(...judged.matchedIds);
      }
      const added = matchedIds.length
        ? yield* retried("add_labels", () => addAiLabelToThreads(run.db, label.id, matchedIds))
        : [];
      if (added.length > 0) {
        const mailboxOf = new Map(candidates.map((c) => [c.id, c.mailboxId]));
        const byMailbox = new Map<string, string[]>();
        for (const threadId of added) {
          const mailboxId = mailboxOf.get(threadId);
          if (!mailboxId) continue;
          const list = byMailbox.get(mailboxId) ?? [];
          list.push(threadId);
          byMailbox.set(mailboxId, list);
        }
        for (const [mailboxId, threadIds] of byMailbox) {
          yield* retried("announce_backfill", () =>
            announceToMember(run.env, {
              orgId: label.orgId,
              memberId: label.memberId,
              mailboxId,
              threadId: threadIds,
            }),
          );
        }
      }
      return {
        status: "done" as const,
        tokensIn,
        tokensOut,
        added: added.length,
        scanned: candidates.length,
      };
    }).pipe(
      Effect.match({
        onSuccess: (result) => ({ ok: true as const, result }),
        onFailure: (failure) => ({ ok: false as const, failure }),
      }),
    ),
  );

  if (outcome.ok) {
    log.info("mail.label_backfill", {
      labelId: job.labelId,
      ...outcome.result,
      durationMs: Date.now() - started,
    });
    message.ack();
    return { usage: { tokensIn: outcome.result.tokensIn, tokensOut: outcome.result.tokensOut } };
  }

  const permanent = outcome.failure instanceof Permanent;
  log.warn("mail.label_backfill_failed", {
    labelId: job.labelId,
    step: outcome.failure.step,
    permanent,
    attempts: message.attempts,
    error: outcome.failure.cause,
    durationMs: Date.now() - started,
  });
  if (permanent || message.attempts > maxRetries) {
    message.ack();
  } else {
    message.retry({ delaySeconds: Math.min(30 * 2 ** (message.attempts - 1), 600) });
  }
  return;
};
