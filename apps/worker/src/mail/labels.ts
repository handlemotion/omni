import {
  labelCreateBodySchema,
  labelUpdateBodySchema,
  type LabelBackfillResponse,
  type LabelsResponse,
  type ThreadLabelResponse,
} from "@omni/contracts";
import {
  createLabel,
  deleteLabel,
  getLabelForBackfill,
  listLabels,
  setThreadLabel,
  updateLabel,
  type LabelWrite,
} from "@omni/db";
import { Hono, type Context } from "hono";
import { canClassify } from "../billing.ts";
import type { AppEnv } from "../context.ts";
import { apiError } from "../errors.ts";
import { limitPerMember } from "../rate-limiter.ts";
import { announceToMember } from "../realtime-announce.ts";
import { idempotencyHeader, zValidator } from "../validator.ts";
import type { LabelBackfillJob } from "./jobs.ts";

function answer(c: Context<AppEnv>, written: LabelWrite) {
  if ("label" in written) return c.json({ label: written.label }, written.created ? 201 : 200);
  if (written.error === "not_found") return apiError(c, "not_found", "label not found");
  if (written.error === "parent") {
    return apiError(c, "too_deep", "a label nests only under a top-level label of yours");
  }
  return apiError(c, "name_taken", "a label with that name is already there");
}

async function queueBackfill(c: Context<AppEnv>, labelId: string) {
  if (!c.var.config.GEMINI_API_KEY) return false;
  if (!(await canClassify(c.var.db, c.var.config, c.var.member.orgId))) return false;
  const job: LabelBackfillJob = {
    kind: "label_backfill",
    orgId: c.var.member.orgId,
    memberId: c.var.member.id,
    labelId,
    jobId: crypto.randomUUID(),
    requestId: c.var.requestId,
  };
  await c.env.AI_QUEUE.send(job);
  return true;
}

async function markThread(c: Context<AppEnv>, on: boolean) {
  const { db, member } = c.var;
  const threadId = c.req.param("id")!;
  const marked = await setThreadLabel(db, member.id, threadId, c.req.param("labelId")!, on);
  if (!marked) return apiError(c, "not_found", "not found");
  c.executionCtx.waitUntil(
    announceToMember(c.env, {
      orgId: marked.orgId,
      mailboxId: marked.mailboxId,
      memberId: member.id,
      threadId,
    }),
  );
  return c.json({ labels: marked.labels } satisfies ThreadLabelResponse);
}

/** The member's mail labels, and putting them on threads. The AI labels are lanes (`/lane`). */
export const mailLabels = new Hono<AppEnv>()
  .get("/labels", async (c) =>
    c.json({ labels: await listLabels(c.var.db, c.var.member.id) } satisfies LabelsResponse),
  )

  .post("/labels", zValidator("json", labelCreateBodySchema), async (c) => {
    const written = await createLabel(c.var.db, c.var.member.id, c.req.valid("json"));
    if ("label" in written && written.created) {
      c.executionCtx.waitUntil(queueBackfill(c, written.label.id));
    }
    return answer(c, written);
  })

  .patch("/labels/:id", zValidator("json", labelUpdateBodySchema), async (c) =>
    answer(c, await updateLabel(c.var.db, c.var.member.id, c.req.param("id"), c.req.valid("json"))),
  )

  .post("/labels/:id/backfill", limitPerMember("actions"), async (c) => {
    const label = await getLabelForBackfill(c.var.db, c.var.member.id, c.req.param("id"));
    if (!label) return apiError(c, "not_found", "label not found");
    const queued = await queueBackfill(c, label.id);
    return c.json({ queued } satisfies LabelBackfillResponse, 202);
  })

  .delete("/labels/:id", async (c) => {
    if (!(await deleteLabel(c.var.db, c.var.member.id, c.req.param("id")))) {
      return apiError(c, "not_found", "label not found");
    }
    return c.body(null, 204);
  })

  .put(
    "/threads/:id/labels/:labelId",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    (c) => markThread(c, true),
  )

  .delete(
    "/threads/:id/labels/:labelId",
    limitPerMember("actions"),
    zValidator("header", idempotencyHeader),
    (c) => markThread(c, false),
  );
