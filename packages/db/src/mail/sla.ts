import { addBusinessMinutes, type BusinessSchedule } from "@omni/mail-core/business-hours";
import { and, eq } from "drizzle-orm";
import type { Ex as Executor, Tx } from "../pg.ts";
import { businessHours, conversationPriority, slaPolicies, threads } from "../schema/index.ts";

type Priority = (typeof conversationPriority.enumValues)[number];

interface SlaClocks {
  priority: Priority;
  firstRespondedAt: Date | null;
  responseClockAt: Date | null;
  resolutionClockAt: Date | null;
}

interface DueTimes {
  firstResponseDueAt: Date | null;
  nextResponseDueAt: Date | null;
  resolutionDueAt: Date | null;
}

interface Targets {
  firstResponseMinutes: number | null;
  nextResponseMinutes: number | null;
  resolutionMinutes: number | null;
  /** Null: every minute counts. */
  schedule: BusinessSchedule | null;
}

async function targetsFor(tx: Executor, mailboxId: string, priority: Priority) {
  const [row] = await tx
    .select({
      firstResponseMinutes: slaPolicies.firstResponseMinutes,
      nextResponseMinutes: slaPolicies.nextResponseMinutes,
      resolutionMinutes: slaPolicies.resolutionMinutes,
      businessHoursOnly: slaPolicies.businessHoursOnly,
      timezone: businessHours.timezone,
      windows: businessHours.windows,
      holidays: businessHours.holidays,
    })
    .from(slaPolicies)
    .leftJoin(businessHours, eq(businessHours.mailboxId, slaPolicies.mailboxId))
    .where(and(eq(slaPolicies.mailboxId, mailboxId), eq(slaPolicies.priority, priority)));
  if (!row) return null;
  return {
    firstResponseMinutes: row.firstResponseMinutes,
    nextResponseMinutes: row.nextResponseMinutes,
    resolutionMinutes: row.resolutionMinutes,
    schedule:
      row.businessHoursOnly && row.timezone
        ? { timezone: row.timezone, windows: row.windows ?? [], holidays: row.holidays ?? [] }
        : null,
  } satisfies Targets;
}

function due(clock: Date | null, minutes: number | null, schedule: BusinessSchedule | null) {
  return clock && minutes !== null ? addBusinessMinutes(clock, minutes, schedule) : null;
}

/** Due times from the clocks: first response until we first reply, next response after it. */
export const dueTimes: (clocks: SlaClocks, targets: Targets | null) => DueTimes = (
  clocks,
  targets,
) => {
  if (!targets) return { firstResponseDueAt: null, nextResponseDueAt: null, resolutionDueAt: null };
  const { schedule } = targets;
  return {
    firstResponseDueAt: clocks.firstRespondedAt
      ? null
      : due(clocks.responseClockAt, targets.firstResponseMinutes, schedule),
    nextResponseDueAt: clocks.firstRespondedAt
      ? due(clocks.responseClockAt, targets.nextResponseMinutes, schedule)
      : null,
    resolutionDueAt: due(clocks.resolutionClockAt, targets.resolutionMinutes, schedule),
  };
};

/**
 * Sets the conversation's clocks (fields left out stay as they are) and recomputes its due
 * times. Call inside the transaction that locked the row. Returns the row with both applied.
 */
export async function setSlaClocks<
  Row extends SlaClocks & DueTimes & { id: string; mailboxId: string },
>(
  tx: Tx,
  row: Row,
  clocks: Partial<Pick<SlaClocks, "responseClockAt" | "resolutionClockAt">> = {},
) {
  const next = { ...row, ...clocks };
  const anyClock = next.responseClockAt || next.resolutionClockAt;
  const times = anyClock
    ? dueTimes(next, await targetsFor(tx, row.mailboxId, next.priority))
    : dueTimes(next, null);
  const updated = { ...next, ...times };
  const same =
    sameTime(row.responseClockAt, updated.responseClockAt) &&
    sameTime(row.resolutionClockAt, updated.resolutionClockAt) &&
    sameTime(row.firstResponseDueAt, updated.firstResponseDueAt) &&
    sameTime(row.nextResponseDueAt, updated.nextResponseDueAt) &&
    sameTime(row.resolutionDueAt, updated.resolutionDueAt);
  if (!same) {
    await tx
      .update(threads)
      .set({
        responseClockAt: updated.responseClockAt,
        resolutionClockAt: updated.resolutionClockAt,
        ...times,
      })
      .where(eq(threads.id, row.id));
  }
  return updated satisfies Row;
}

function sameTime(a: Date | null, b: Date | null) {
  return (a?.getTime() ?? null) === (b?.getTime() ?? null);
}
