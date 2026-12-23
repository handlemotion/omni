import type { McpServer } from "@modelcontextprotocol/server";
import { CALENDAR_TEXT_MAX, CALENDAR_TITLE_MAX } from "@omni/contracts";
import { forMember } from "@omni/db";
import { instantOf, isIanaZone, nextDay } from "@omni/mail-core/calendar";
import { z } from "zod";
import { announceCalendars } from "../../calendar/http.ts";
import { calendarDayUrl, localDay, localTime, pickMailbox } from "../calendar.ts";
import { result, toolError } from "../format.ts";
import { meetingsWorkspaces, type MeetingsWorkspace } from "../meetings.ts";
import { guarded, recordMcpWrite, type ToolContext } from "../server.ts";

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const PRIVATE =
  "Only events with no guests: Wok invites guests by mail, so events with guests stay with the person in Wok.";

const fields = {
  title: z.string().trim().min(1).max(CALENDAR_TITLE_MAX),
  start: z
    .string()
    .describe(
      "ISO 8601 with an offset (2026-12-23T11:00:00-06:00), or a wall time without one (2026-12-23T11:00) read in `time_zone`. For an all-day event, the first day (2026-12-25).",
    ),
  end: z
    .string()
    .describe("As `start`. For an all-day event, the last day, included (2026-12-25)."),
  all_day: z.boolean().default(false),
  time_zone: z
    .string()
    .refine(isIanaZone, "an IANA time zone")
    .optional()
    .describe("IANA zone the event is in, such as America/Mexico_City. Needed for wall times."),
  location: z.string().max(CALENDAR_TITLE_MAX).nullable().optional(),
  description: z.string().max(CALENDAR_TEXT_MAX).nullable().optional(),
  video_link: z
    .url({ protocol: /^https$/ })
    .max(2000)
    .nullable()
    .optional(),
  busy: z.boolean().optional().describe("Whether it counts as busy time. Default true."),
};

const createInput = z.object({
  ...fields,
  inbox: z
    .string()
    .min(1)
    .optional()
    .describe("Whose calendar: an inbox id or address. Default: the person's own inbox."),
  workspace: z.string().min(1).optional().describe("One workspace id."),
});

const updateInput = z.object({
  id: z.string().min(1).describe("The event id, from `calendar_events`."),
  title: fields.title.optional(),
  start: fields.start.optional(),
  end: fields.end.optional(),
  all_day: z.boolean().optional(),
  time_zone: fields.time_zone,
  location: fields.location,
  description: fields.description,
  video_link: fields.video_link,
  busy: fields.busy,
  workspace: z.string().min(1).optional(),
});

const deleteInput = z.object({
  id: z.string().min(1).describe("The event id, from `calendar_events`."),
  workspace: z.string().min(1).optional(),
});

const eventOutput = z.object({
  id: z.string(),
  title: z.string(),
  start: z.string(),
  end: z.string(),
  local_start: z.string().nullable().describe("`YYYY-MM-DD HH:MM` in the event's zone."),
  all_day: z.boolean(),
  inbox: z.string().describe("The inbox whose calendar it is on."),
  url: z.string().describe("Open its day on the calendar in Wok."),
});

function instant(value: string, zone: string | undefined) {
  const wall = WALL.exec(value);
  if (wall) {
    if (!zone) return null;
    const [, y, mo, d, h, mi, s] = wall.map(Number);
    return instantOf(
      { year: y!, month: mo!, day: d!, hour: h!, minute: mi!, second: s || 0 },
      zone,
    );
  }
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : new Date(at);
}

type Span = { error: string } | { start: Date; end: Date };

function span(input: { start: string; end: string; all_day: boolean; time_zone?: string }) {
  if (input.all_day) {
    if (!DAY.test(input.start) || !DAY.test(input.end)) {
      {
        const failed: Span = {
          error: "For an all-day event, give `start` and `end` as days, YYYY-MM-DD.",
        };
        return failed;
      }
    }
    const days: Span = {
      start: new Date(`${input.start}T00:00:00Z`),
      end: new Date(`${nextDay(input.end)}T00:00:00Z`),
    };
    return days;
  }
  const start = instant(input.start, input.time_zone);
  const end = instant(input.end, input.time_zone);
  if (!start || !end) {
    {
      const failed: Span = {
        error:
          "Give `start` and `end` as ISO 8601 with an offset, or as wall times with `time_zone`.",
      };
      return failed;
    }
  }
  const timed: Span = { start, end };
  return timed;
}

const REFUSED: Record<string, string> = {
  not_found: "No event with that id you can change. Ids come from `calendar_events`.",
  not_organizer:
    "That event came from someone else's invitation or a Google calendar: only its organizer changes it.",
  window_too_large: "That is too long for one event.",
};

function refusal(status: string, field?: string) {
  if (status === "invalid_event") return `Wok refused the event's ${field ?? "details"}.`;
  return REFUSED[status] ?? "Wok could not change the event.";
}

const optional = <T>(value: T | undefined) => (value === undefined ? {} : value);

async function view(context: ToolContext, workspace: MeetingsWorkspace, eventId: string) {
  const found = await forMember(context.db, workspace.memberId).calendar.event(eventId);
  if (found.status !== "ok") return null;
  const e = found.event;
  const zone = e.timeZone ?? "UTC";
  const mailboxes = await forMember(context.db, workspace.memberId).listMailboxes();
  return {
    event: e,
    shown: {
      id: e.id,
      title: e.title,
      start: e.start.toISOString(),
      end: e.end.toISOString(),
      local_start: e.allDay ? null : localTime(e.start, zone),
      all_day: e.allDay,
      inbox: mailboxes.find((m) => m.id === e.mailboxId)?.address ?? "",
      url: calendarDayUrl(
        context.webAppURL,
        workspace.slug,
        e.allDay && e.startDay ? e.startDay : localDay(e.start, zone),
      ),
    },
  };
}

async function locate(context: ToolContext, workspaces: MeetingsWorkspace[], eventId: string) {
  for (const workspace of workspaces) {
    const seen = await view(context, workspace, eventId);
    if (seen) return { workspace, ...seen };
  }
  return null;
}

const DAY_MS = 86_400_000;
const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

function currentTime(
  event: { start: Date; end: Date; startDay: string | null; endDay: string | null },
  allDay: boolean,
  end: boolean,
) {
  const at = end ? event.end : event.start;
  if (!allDay) return at.toISOString();
  if (end) return event.endDay ? dayBefore(event.endDay) : at.toISOString().slice(0, 10);
  return event.startDay ?? at.toISOString().slice(0, 10);
}

type Found = {
  start: Date;
  end: Date;
  allDay: boolean;
  startDay: string | null;
  endDay: string | null;
  timeZone: string | null;
};

type NewTimes = { error: string } | { start?: Date; end?: Date; allDay?: boolean };

function newTimes(input: z.infer<typeof updateInput>, event: Found) {
  if (input.start === undefined && input.end === undefined && input.all_day === undefined) {
    const unchanged: NewTimes = {};
    return unchanged;
  }
  const allDay = input.all_day ?? event.allDay;
  const zone = input.time_zone ?? event.timeZone ?? undefined;
  const spanned = span({
    start: input.start ?? currentTime(event, allDay, false),
    end: input.end ?? currentTime(event, allDay, true),
    all_day: allDay,
    ...(zone ? { time_zone: zone } : {}),
  });
  const next: NewTimes = "error" in spanned ? spanned : { ...spanned, allDay };
  return next;
}

const patchOf = (input: z.infer<typeof updateInput>) => ({
  ...(input.title !== undefined ? { title: input.title } : {}),
  ...(input.time_zone !== undefined ? { timeZone: input.time_zone } : {}),
  ...(input.location !== undefined ? { location: input.location } : {}),
  ...(input.description !== undefined ? { description: input.description } : {}),
  ...(input.video_link !== undefined ? { conferenceUrl: input.video_link } : {}),
  ...(input.busy !== undefined ? { busy: input.busy } : {}),
});

const hasGuests = (event: { attendees: { address: string }[] }, inbox: string) =>
  event.attendees.some((a) => a.address.toLowerCase() !== inbox.toLowerCase());

function announce(context: ToolContext, event: { calendarId: string; mailboxId: string }) {
  context.waitUntil(announceCalendars(context.env, context.db, context.log, [event]));
}

async function chooseCalendar(
  context: ToolContext,
  workspaces: MeetingsWorkspace[],
  inbox: string | undefined,
) {
  for (const workspace of workspaces) {
    const calendar = forMember(context.db, workspace.memberId).calendar;
    const own = (await calendar.calendars()).filter((c) => !c.readOnly);
    const picked = inbox ? pickMailbox(own, inbox) : own.find((c) => c.kind === "personal");
    if (picked) return { workspace, calendarId: picked.id };
  }
  return null;
}

async function create(context: ToolContext, input: z.infer<typeof createInput>) {
  const wait = await context.rateLimit("actions");
  if (wait) return toolError(`Too many changes. Try again in ${wait} seconds.`);
  const reached = await meetingsWorkspaces(context, input.workspace);
  if ("error" in reached) return toolError(reached.error);
  const times = span(input);
  if ("error" in times) return toolError(times.error);
  const target = await chooseCalendar(context, reached.workspaces, input.inbox);
  if (!target) {
    return toolError(
      input.inbox
        ? `No calendar of "${input.inbox}" you can add to. Call \`inbox\` to list your inboxes.`
        : "You have no inbox of your own here. Name one in `inbox`.",
    );
  }
  const { workspace } = target;
  const made = await forMember(context.db, workspace.memberId).calendar.createEvent(
    {
      calendarId: target.calendarId,
      title: input.title,
      start: times.start,
      end: times.end,
      allDay: input.all_day,
      timeZone: input.time_zone ?? null,
      location: input.location ?? null,
      description: input.description ?? null,
      conferenceUrl: input.video_link ?? null,
      ...optional(input.busy === undefined ? undefined : { busy: input.busy }),
    },
    context.requestId,
  );
  if (made.status !== "ok")
    return toolError(refusal(made.status, (made as { field?: string }).field));
  await recordMcpWrite(
    context,
    { orgId: workspace.orgId, memberId: workspace.memberId },
    "mcp.calendar_create_event",
    made.eventId,
  );
  const seen = await view(context, workspace, made.eventId);
  if (!seen) return toolError("The event was made but could not be read back.");
  announce(context, seen.event);
  return result({ event: seen.shown });
}

async function update(context: ToolContext, input: z.infer<typeof updateInput>) {
  const wait = await context.rateLimit("actions");
  if (wait) return toolError(`Too many changes. Try again in ${wait} seconds.`);
  const reached = await meetingsWorkspaces(context, input.workspace);
  if ("error" in reached) return toolError(reached.error);
  const found = await locate(context, reached.workspaces, input.id);
  if (!found) return toolError(REFUSED.not_found!);
  if (hasGuests(found.event, found.shown.inbox)) return toolError(PRIVATE);
  const times = newTimes(input, found.event);
  if ("error" in times) return toolError(times.error);
  const changed = await forMember(context.db, found.workspace.memberId).calendar.updateEvent(
    input.id,
    { ...times, ...patchOf(input) },
    context.requestId,
  );
  if (changed.status !== "ok") {
    return toolError(refusal(changed.status, (changed as { field?: string }).field));
  }
  await recordMcpWrite(
    context,
    { orgId: found.workspace.orgId, memberId: found.workspace.memberId },
    "mcp.calendar_update_event",
    input.id,
  );
  const seen = await view(context, found.workspace, input.id);
  if (!seen) return toolError(REFUSED.not_found!);
  announce(context, seen.event);
  return result({ event: seen.shown });
}

async function remove(context: ToolContext, input: z.infer<typeof deleteInput>) {
  const wait = await context.rateLimit("actions");
  if (wait) return toolError(`Too many changes. Try again in ${wait} seconds.`);
  const reached = await meetingsWorkspaces(context, input.workspace);
  if ("error" in reached) return toolError(reached.error);
  const found = await locate(context, reached.workspaces, input.id);
  if (!found) return toolError(REFUSED.not_found!);
  if (hasGuests(found.event, found.shown.inbox)) return toolError(PRIVATE);
  const gone = await forMember(context.db, found.workspace.memberId).calendar.deleteEvent(
    input.id,
    context.requestId,
  );
  if (gone.status !== "ok") return toolError(refusal(gone.status));
  await recordMcpWrite(
    context,
    { orgId: found.workspace.orgId, memberId: found.workspace.memberId },
    "mcp.calendar_delete_event",
    input.id,
  );
  announce(context, found.event);
  return result({ deleted: true, id: input.id, title: found.event.title });
}

const WRITE = { readOnlyHint: false, openWorldHint: false };

export function registerCalendarWrite(server: McpServer, context: ToolContext) {
  server.registerTool(
    "calendar_create_event",
    {
      title: "Add an event",
      description: `Adds an event to the person's calendar (their own inbox's, or the inbox named). ${PRIVATE} Nothing is sent to anyone. Returns the event with its \`url\`.`,
      inputSchema: createInput,
      outputSchema: z.object({ event: eventOutput }),
      annotations: { ...WRITE, destructiveHint: false, idempotentHint: false },
    },
    (input) => guarded(context, "calendar_create_event", () => create(context, input)),
  );
  server.registerTool(
    "calendar_update_event",
    {
      title: "Change an event",
      description: `Moves or edits an event made in Wok: its title, time, place, notes or video link. Only the fields given change. ${PRIVATE} Invitations from other people and Google calendar events are theirs to change.`,
      inputSchema: updateInput,
      outputSchema: z.object({ event: eventOutput }),
      annotations: { ...WRITE, destructiveHint: false, idempotentHint: true },
    },
    (input) => guarded(context, "calendar_update_event", () => update(context, input)),
  );
  server.registerTool(
    "calendar_delete_event",
    {
      title: "Delete an event",
      description: `Takes an event made in Wok off the calendar. ${PRIVATE} Invitations from other people are answered in Wok instead.`,
      inputSchema: deleteInput,
      outputSchema: z.object({ deleted: z.boolean(), id: z.string(), title: z.string() }),
      annotations: { ...WRITE, destructiveHint: true, idempotentHint: true },
    },
    (input) => guarded(context, "calendar_delete_event", () => remove(context, input)),
  );
}
