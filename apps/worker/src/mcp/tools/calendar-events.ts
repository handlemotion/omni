import type { McpServer } from "@modelcontextprotocol/server";
import { CALENDAR_WINDOW_MAX_DAYS } from "@omni/contracts";
import { replyHeadersOf, type CalendarEventView } from "@omni/db";
import { z } from "zod";
import {
  calendarDayUrl,
  DAY_MS,
  localDay,
  localTime,
  pickMailbox,
  THIRD_PARTY_EVENTS,
  when,
  workspaceSlugs,
  zoneInput,
} from "../calendar.ts";
import { personSchema, result, toolError } from "../format.ts";
import { readsFor, unknownMailbox } from "../scope.ts";
import { guarded, type ToolContext } from "../server.ts";

const DESCRIPTION_MAX = 1_500;
const ATTENDEES_MAX = 50;

const inputSchema = z.object({
  after: when.optional().describe("Events that end after this (ISO 8601). Default: now."),
  before: when
    .optional()
    .describe(
      `Events that start before this (ISO 8601). Default: 7 days after \`after\`. At most ${CALENDAR_WINDOW_MAX_DAYS} days after it.`,
    ),
  query: z
    .string()
    .trim()
    .max(200)
    .default("")
    .describe("Words in the title or place, each required, any case. Empty: every event."),
  people: z
    .array(z.string().trim().min(2).max(200))
    .max(5)
    .default([])
    .describe(
      "People in the event, by address (ana@acme.com), domain (@acme.com) or part of a name (Ana). Each must be the organizer or an attendee.",
    ),
  inbox: z
    .string()
    .min(1)
    .optional()
    .describe("Only this inbox's calendars: its id or address. Default: every inbox."),
  time_zone: zoneInput
    .default("UTC")
    .describe("IANA zone for `local_start`, `local_end` and `url`, such as America/Mexico_City."),
  workspace: z.string().min(1).optional().describe("One workspace id."),
  limit: z.number().int().min(1).max(200).default(50),
});

const eventSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["confirmed", "tentative", "cancelled"]),
  start: z.string().describe("ISO 8601, UTC."),
  end: z.string(),
  local_start: z.string().describe("`YYYY-MM-DD HH:MM` in `time_zone`."),
  local_end: z.string(),
  all_day: z.boolean(),
  start_day: z.string().nullable().describe("An all-day event's first day."),
  end_day: z.string().nullable().describe("An all-day event's day after its last."),
  event_time_zone: z.string().nullable().describe("The zone the event was made in."),
  recurring: z.boolean(),
  busy: z.boolean().describe("Whether it counts as busy time."),
  location: z.string().nullable(),
  video_link: z.string().nullable(),
  description: z.string().nullable(),
  organizer: personSchema.nullable(),
  organizing: z.boolean().describe("The inbox organizes it."),
  attendees: z.array(
    personSchema.extend({
      role: z.string(),
      response: z.string().describe("needs_action, accepted, declined, tentative or delegated."),
    }),
  ),
  attendee_count: z.number(),
  my_response: z.string().nullable().describe("The inbox's own answer; null when not invited."),
  inbox: z.string().describe("The inbox whose calendar it is on."),
  workspace: z.string(),
  source: z
    .enum(["invite", "omni", "google"])
    .describe("invite: from an invitation by mail. omni: made in Wok. google: a Google calendar."),
  thread_id: z.string().nullable().describe("The mail thread it came in, for `fetch`."),
  url: z.string().describe("Open its day on the calendar in Wok. Cite it when you answer."),
});

const outputSchema = z.object({
  time_zone: z.string(),
  after: z.string(),
  before: z.string(),
  events: z.array(eventSchema),
  more: z.boolean().describe("More events matched than `limit`: narrow the window or raise it."),
});

const lower = (value: string | null | undefined) => (value ?? "").toLowerCase();

function matches(event: CalendarEventView, words: string[], people: string[]) {
  const text = `${lower(event.title)} ${lower(event.location)}`;
  if (!words.every((w) => text.includes(w))) return false;
  const persons = [...(event.organizer ? [event.organizer] : []), ...event.attendees].map(
    (p) => `${lower(p.address)} ${lower(p.name)}`,
  );
  return people.every((wanted) => persons.some((p) => p.includes(wanted)));
}

const cut = (text: string | null, max: number) =>
  text && text.length > max ? `${text.slice(0, max)}…` : text;

async function threadIds(context: ToolContext, events: readonly CalendarEventView[]) {
  const pairs = new Map<string, { mailboxId: string; messageId: string }>();
  for (const e of events) {
    if (e.messageId)
      pairs.set(`${e.mailboxId} ${e.messageId}`, {
        mailboxId: e.mailboxId,
        messageId: e.messageId,
      });
  }
  const found = await Promise.all(
    [...pairs].map(
      async ([key, pair]) => [key, (await replyHeadersOf(context.db, pair))?.threadId] as const,
    ),
  );
  return new Map(found.map(([key, id]) => [key, id ?? null]));
}

async function list(context: ToolContext, input: z.infer<typeof inputSchema>) {
  const after = input.after ?? new Date();
  const before = input.before ?? new Date(after.getTime() + 7 * DAY_MS);
  if (!(before > after)) return toolError("`before` must be after `after`.");
  if (before.getTime() - after.getTime() > CALENDAR_WINDOW_MAX_DAYS * DAY_MS) {
    return toolError(`A window covers at most ${CALENDAR_WINDOW_MAX_DAYS} days. Narrow it.`);
  }
  const scoped = readsFor(context, input.workspace);
  if ("error" in scoped) return toolError(scoped.error);
  const mailboxes = await scoped.reads.listMailboxes();
  const only = input.inbox ? pickMailbox(mailboxes, input.inbox) : null;
  if (input.inbox && !only) return toolError(unknownMailbox(input.inbox));
  const listed = await scoped.reads.calendar.events({ from: after, to: before });
  if (listed.status !== "ok") return toolError("Wok could not read that window. Narrow it.");
  const words = input.query.toLowerCase().split(/\s+/).filter(Boolean);
  const people = input.people.map((p) => p.toLowerCase());
  const matched = listed.events.filter(
    (e) => (!only || e.mailboxId === only.id) && matches(e, words, people),
  );
  const shown = matched.slice(0, input.limit);
  const [slugs, threads] = await Promise.all([
    workspaceSlugs(
      context,
      shown.map((e) => e.orgId),
    ),
    threadIds(context, shown),
  ]);
  const addressOf = new Map(mailboxes.map((m) => [m.id, m.address]));
  const zone = input.time_zone;
  const events = shown.map((e) => {
    const workspace = slugs.get(e.orgId);
    const day = e.allDay && e.startDay ? e.startDay : localDay(e.start, zone);
    return {
      id: e.id,
      title: e.title,
      status: e.status,
      start: e.start.toISOString(),
      end: e.end.toISOString(),
      local_start: localTime(e.start, zone),
      local_end: localTime(e.end, zone),
      all_day: e.allDay,
      start_day: e.startDay,
      end_day: e.endDay,
      event_time_zone: e.timeZone,
      recurring: e.recurring,
      busy: e.busy,
      location: e.location,
      video_link: e.conferenceUrl,
      description: cut(e.description, DESCRIPTION_MAX),
      organizer: e.organizer,
      organizing: e.organizing,
      attendees: e.attendees.slice(0, ATTENDEES_MAX).map((a) => ({
        name: a.name,
        address: a.address,
        role: a.role,
        response: a.response,
      })),
      attendee_count: e.attendees.length,
      my_response: e.myResponse,
      inbox: addressOf.get(e.mailboxId) ?? "",
      workspace: workspace?.name ?? "",
      source: e.source,
      thread_id: e.messageId ? (threads.get(`${e.mailboxId} ${e.messageId}`) ?? null) : null,
      url: workspace ? calendarDayUrl(context.webAppURL, workspace.slug, day) : "",
    };
  });
  return result({
    time_zone: zone,
    after: after.toISOString(),
    before: before.toISOString(),
    events,
    more: matched.length > shown.length,
  });
}

export function registerCalendarEvents(server: McpServer, context: ToolContext) {
  server.registerTool(
    "calendar_events",
    {
      title: "Calendar events",
      description: `The person's calendar: the events on every inbox they can open (invitations that came by mail, events made in Wok, and a Gmail account's Google calendars), in a window, soonest first. Default: the next 7 days. Filter by words in the title or place and by people. Each event has its time in UTC and in \`time_zone\`, its people and their answers, the video link, the mail thread it came in (for \`fetch\`) and a \`url\`. Use \`calendar_find_times\` for free time. ${THIRD_PARTY_EVENTS}`,
      inputSchema,
      outputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input) => guarded(context, "calendar_events", () => list(context, input)),
  );
}
