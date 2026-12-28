import { lockSharedConversation, type ChangeResult, type Executor } from "./conversation-core.ts";
import { applyStatus, assign, recordFirstResponse } from "./conversation-steps.ts";
import { setSlaClocks } from "./sla.ts";

/**
 * Updates shared conversation state after a teammate replies: open moves to pending, unassigned
 * threads are claimed by the replier, and first response is recorded. No-op on personal mailboxes.
 */
export async function applyAgentReply(
  db: Executor,
  input: { threadId: string; memberId: string; now?: Date; requestId?: string },
) {
  const now = input.now ?? new Date();
  return db.transaction<ChangeResult>(async (tx) => {
    const locked = await lockSharedConversation(tx, input.threadId, input.memberId);
    if (!locked.ok) return { ok: false, reason: locked.reason };
    const { row } = locked;
    const status = await applyStatus(tx, row, { type: "agent_reply" }, now, input.memberId);
    const claimed = row.assigneeMemberId
      ? { row: status.row, changed: false }
      : await assign(tx, status.row, input.memberId, input.memberId, now, { cause: "first_reply" });
    const responded = await recordFirstResponse(tx, claimed.row, input.memberId, now);
    const answered = await setSlaClocks(tx, responded.row, { responseClockAt: null });
    const result: ChangeResult = {
      ok: true,
      changed: status.changed || claimed.changed || responded.changed,
      conversation: answered,
      queuedActions: status.queuedActions,
      notified: [],
    };
    return result;
  });
}
