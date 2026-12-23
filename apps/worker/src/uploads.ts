import { takeExpiredUploads } from "@omni/db";
import { openDb } from "./db.ts";
import { createLogger } from "./log.ts";

const BATCH = 500;
const MAX_BATCHES = 10;

/**
 * Deletes expired unsent uploads in batches, up to 5,000 a run; the next run takes the rest
 * (`more`). Safe to run twice.
 */
export async function cleanupExpiredUploads(env: Env) {
  const { db, close } = openDb(env);
  const log = createLogger({ component: "uploads", requestId: crypto.randomUUID() });
  let deleted = 0;
  let more = true;
  try {
    for (let i = 0; more && i < MAX_BATCHES; i++) {
      const taken = await takeExpiredUploads(db, (keys) => env.MAIL_BUCKET.delete(keys), BATCH);
      deleted += taken;
      more = taken === BATCH;
    }
    log.info("uploads.expired", { deleted, more });
  } finally {
    await close();
  }
}
