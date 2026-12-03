import { and, eq } from "drizzle-orm";
import { meetingsActions } from "../schema/meetings.ts";
import { NOT_FOUND, withMeeting, type Ex, type MeetingsActor } from "./core.ts";
import { meetingView } from "./read.ts";

/**
 * The meeting a calendar task was accepted from, when the actor can open it; `not_found`
 * otherwise, so a task never tells who cannot open the meeting that it came from one.
 */
export async function meetingOfTask(ex: Ex, actor: MeetingsActor | null, taskId: string) {
  if (!actor?.scopeOrgId) return NOT_FOUND;
  const [action] = await ex
    .select({ id: meetingsActions.id, meetingId: meetingsActions.meetingId })
    .from(meetingsActions)
    .where(and(eq(meetingsActions.orgId, actor.scopeOrgId), eq(meetingsActions.taskId, taskId)))
    .limit(1);
  if (!action) return NOT_FOUND;
  return withMeeting(ex, actor, action.meetingId, "viewer", async ({ meeting }) => ({
    status: "ok" as const,
    actionId: action.id,
    meeting: meetingView(meeting),
  }));
}
