import type { McpServer } from "@modelcontextprotocol/server";
import { CALENDAR_WINDOW_MAX_DAYS } from "@omni/contracts";
import { freeSlots } from "@omni/mail-core/calendar";
import { z } from "zod";
import { DAY_MS, localDay, localTime, pickMailbox, when, zoneInput } from "../calendar.ts";
import { result, toolError } from "../format.ts";
import { readsFor, unknownMailbox } from "../scope.ts";
import { guarded, type ToolContext } from "../server.ts";

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const SLOTS_MAX = 10;

const clockTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/, "HH:MM, 24-hour")
  .transform((value) => {
    const [h = 0, m = 0] = value.split(":").map(Number);
    return h * 60 + m;
  });

const inputSchema = z.object({
  duration_minutes: z.number().int().min(5).max(480).describe("How long the meeting is."),
  time_zone: zoneInput.describe(
    "IANA zone the working hours are in and the slots are written in, such as America/Mexico_City. Ask the person when you do not know it.",
  ),
  after: when.optional().describe("Earliest start (ISO 8601). Default: now."),
  before: when
    .optional()
    .describe(
      `Latest end (ISO 8601). Default: 7 days after \`after\`. At most ${CALENDAR_WINDOW_MAX_DAYS} days after it.`,
    ),
  day_start: clockTime.prefault("09:00").describe("When the working day opens, HH:MM."),
  day_end: clockTime.prefault("17:00").describe("When it closes, HH:MM."),
  weekdays: z
    .array(z.enum(WEEKDAYS))
    .min(1)
    .max(7)
    .default(["mon", "tue", "wed", "thu", "fri"])
    .describe("Days that count."),
  inboxes: z
    .array(z.string().min(1))
    .min(1)
    .max(10)
    .optional()
    .describe(
      "Whose calendars must be free: inbox ids or addresses (a teammate's, a shared inbox's). Default: the person's own inboxes.",
    ),
  step_minutes: z
    .number()
    .int()
    .min(5)
    .max(240)
    .optional()
    .describe(
      "Minutes between starts, from the day's opening. Default: 30, or the length when shorter.",
    ),
  workspace: z.string().min(1).optional().describe("One workspace id."),
  limit: z.number().int().min(1).max(SLOTS_MAX).default(SLOTS_MAX),
});

const outputSchema = z.object({
  time_zone: z.string(),
  inboxes: z.array(z.string()).describe("The inboxes whose calendars were checked."),
  slots: z.array(
    z.object({
      start: z.string().describe("ISO 8601, UTC."),
      end: z.string(),
      local_start: z.string().describe("`YYYY-MM-DD HH:MM` in `time_zone`."),
      local_end: z.string(),
    }),
  ),
  text: z.string().describe("The slots by day, ready to paste into a reply."),
  more: z.boolean().describe("The window has more free slots than `limit`."),
});

const dayLabels = new Map<string, Intl.DateTimeFormat>();
function dayLabel(at: Date, zone: string) {
  let format = dayLabels.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    dayLabels.set(zone, format);
  }
  return format.format(at);
}

function pasteable(slots: readonly { start: Date; end: Date }[], zone: string) {
  const days = new Map<string, string[]>();
  for (const slot of slots) {
    const day = localDay(slot.start, zone);
    const label = `${day}|${dayLabel(slot.start, zone)}`;
    const range = `${localTime(slot.start, zone).slice(11)}–${localTime(slot.end, zone).slice(11)}`;
    days.set(label, [...(days.get(label) ?? []), range]);
  }
  const lines = [...days].map(([label, ranges]) => `${label.split("|")[1]}: ${ranges.join(", ")}`);
  return lines.length ? [...lines, `(${zone})`].join("\n") : "";
}

async function find(context: ToolContext, input: z.infer<typeof inputSchema>) {
  const wait = await context.rateLimit("search");
  if (wait) return toolError(`Too many calls. Try again in ${wait} seconds.`);
  const now = new Date();
  const after = input.after && input.after > now ? input.after : now;
  const before = input.before ?? new Date(after.getTime() + 7 * DAY_MS);
  if (!(before > after)) return toolError("`before` must be after `after` and after now.");
  if (before.getTime() - after.getTime() > CALENDAR_WINDOW_MAX_DAYS * DAY_MS) {
    return toolError(`A window covers at most ${CALENDAR_WINDOW_MAX_DAYS} days. Narrow it.`);
  }
  if (input.day_end <= input.day_start) return toolError("`day_end` must be after `day_start`.");
  const scoped = readsFor(context, input.workspace);
  if ("error" in scoped) return toolError(scoped.error);
  const mailboxes = await scoped.reads.listMailboxes();
  const chosen = [];
  for (const wanted of input.inboxes ?? []) {
    const found = pickMailbox(mailboxes, wanted);
    if (!found) return toolError(unknownMailbox(wanted));
    chosen.push(found);
  }
  const checked = input.inboxes ? chosen : mailboxes.filter((m) => m.kind === "personal");
  if (checked.length === 0) {
    return toolError("You have no inbox of your own here. Name the inboxes to check in `inboxes`.");
  }
  const listed = await scoped.reads.calendar.events({ from: after, to: before });
  if (listed.status !== "ok") return toolError("Wok could not read that window. Narrow it.");
  const ids = new Set(checked.map((m) => m.id));
  const busy = listed.events
    .filter((e) => ids.has(e.mailboxId) && e.busy && e.myResponse !== "declined")
    .map((e) => ({ start: e.start, end: e.end }));
  const length = input.duration_minutes;
  const starts = freeSlots(
    {
      timeZone: input.time_zone,
      weekdays: input.weekdays.map((d) => WEEKDAYS.indexOf(d)),
      startMinute: input.day_start,
      endMinute: input.day_end,
      durationMinutes: length,
      stepMinutes: input.step_minutes ?? Math.min(30, length),
      from: after,
      to: before,
    },
    busy,
  );
  const slots = starts
    .slice(0, input.limit)
    .map((start) => ({ start, end: new Date(start.getTime() + length * 60_000) }));
  return result({
    time_zone: input.time_zone,
    inboxes: [...new Set(checked.map((m) => m.address))],
    slots: slots.map((s) => ({
      start: s.start.toISOString(),
      end: s.end.toISOString(),
      local_start: localTime(s.start, input.time_zone),
      local_end: localTime(s.end, input.time_zone),
    })),
    text: pasteable(slots, input.time_zone),
    more: starts.length > slots.length,
  });
}

export function registerCalendarFindTimes(server: McpServer, context: ToolContext) {
  server.registerTool(
    "calendar_find_times",
    {
      title: "Find free times",
      description:
        "Free slots of a given length, soonest first, when every calendar it checks is free: the person's own inboxes by default, or the inboxes named (a teammate's or a shared inbox the person can open). Inside working hours in the time zone given (Wok keeps none per person: ask when you do not know it). Busy events count, declined ones do not. Returns up to 10, with text ready to paste. It books nothing: propose the times and let the person send them.",
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input) => guarded(context, "calendar_find_times", () => find(context, input)),
  );
}
