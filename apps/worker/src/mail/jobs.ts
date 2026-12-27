import { indexParticipants, listThreadsToRecheck, type Db } from "@omni/db";
import { Effect } from "effect";
import { retried, runJob, scopedDb } from "../job-effects.ts";
import { createLogger, type Logger } from "../log.ts";
import { RECHECK_AFTER_MS, type AiJob } from "../queue.ts";
import { cleanupExpiredUploads } from "../uploads.ts";

const BACKFILL_MAX_BATCHES = 20;
const BACKFILL_BUDGET_MS = 20_000;

const QUEUE_BATCH_MAX = 100;
const RECHECK_MAX_THREADS = 5_000;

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
