import {
  labelCreateBodySchema,
  labelUpdateBodySchema,
  type LabelsResponse,
  type ThreadLabelResponse,
} from "@omni/contracts";
import {
  createLabel,
  deleteLabel,
  listLabels,
  setThreadLabel,
  updateLabel,
  type LabelWrite,
} from "@omni/db";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../context.ts";
import { apiError } from "../errors.ts";
import { limitPerMember } from "../rate-limiter.ts";
import { announceToMember } from "../realtime-announce.ts";
import { idempotencyHeader, zValidator } from "../validator.ts";

function answer(c: Context<AppEnv>, written: LabelWrite) {
  if ("label" in written) return c.json({ label: written.label }, written.created ? 201 : 200);
  if (written.error === "not_found") return apiError(c, "not_found", "label not found");
  if (written.error === "parent") {
    return apiError(c, "too_deep", "a label nests only under a top-level label of yours");
  }
  return apiError(c, "name_taken", "a label with that name is already there");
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

  .post("/labels", zValidator("json", labelCreateBodySchema), async (c) =>
    answer(c, await createLabel(c.var.db, c.var.member.id, c.req.valid("json"))),
  )

  .patch("/labels/:id", zValidator("json", labelUpdateBodySchema), async (c) =>
    answer(c, await updateLabel(c.var.db, c.var.member.id, c.req.param("id"), c.req.valid("json"))),
  )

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
