/* oxlint-disable typescript/no-explicit-any -- test reads of tool answers */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Client } from "@modelcontextprotocol/client";
import { schema } from "@omni/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startCalendarStack, type CalendarStack, type Person } from "./calendar-support.ts";
import { connectAgent } from "./mcp-support.ts";
import {
  createMailbox,
  grant,
  postMailEvents,
  seedMessage,
  waitFor,
  WEB_ORIGIN,
  type CookieJar,
} from "./support.ts";

const invite = readFileSync(
  join(import.meta.dirname, "../../../fixtures/ics/google-invite.ics"),
  "utf8",
);

const READ = "openid mail:read calendar:read";
const WRITE = "openid mail:read calendar:read calendar:write";

let stack: CalendarStack;
beforeAll(async () => {
  stack = await startCalendarStack({ vars: { WEB_APP_URL: WEB_ORIGIN, RATE_LIMIT_AUTH: "off" } });
}, 60_000);
afterAll(() => stack?.stop());

async function api(jar: CookieJar, method: string, path: string, body?: unknown) {
  const response = await fetch(new URL(`/api/calendar${path}`, stack.worker.url), {
    method,
    headers: { cookie: jar.header, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  return { status: response.status, body: (text ? JSON.parse(text) : null) as any };
}

async function call(agent: Client, name: string, args: Record<string, unknown>) {
  const answer = await agent.callTool({ name, arguments: args });
  if (answer.isError) throw new Error(JSON.stringify(answer.content));
  return answer.structuredContent as any;
}

const agentOf = (person: Person, scope = READ, workspace?: string) =>
  connectAgent(stack.worker.url, person.jar, { scope, workspace });

let uid = 0;

async function invited() {
  const org = await stack.company(`calmcp-${crypto.randomUUID().slice(0, 8)}`);
  const rodrigo = await stack.member(org.id);
  const outsider = await stack.member(org.id);
  const address = `rodrigo-${crypto.randomUUID().slice(0, 6)}@studio.example`;
  const inbox = await createMailbox(stack.db, org.id, address, "personal");
  await grant(stack.db, org.id, inbox.id, rodrigo.id);
  const ics = invite
    .replaceAll("rodrigo@studio.example", address)
    .replace("Rodrigo@Studio.example", address);
  const seeded = await seedMessage(stack.db, inbox, {
    subject: "Invitation: Acme × Studio: kickoff",
    fromAddress: "ana@acme.example",
    uid: ++uid,
    messageId: `<invite-${crypto.randomUUID()}@google.com>`,
  });
  const r2Key = `${org.id}/${inbox.id}/att/${crypto.randomUUID()}`;
  const env = await stack.worker.server
    .getWorker<{ MAIL_BUCKET: { put(key: string, body: string): Promise<unknown> } }>()
    .getEnv();
  await env.MAIL_BUCKET.put(r2Key, ics);
  await stack.db.insert(schema.attachments).values({
    orgId: org.id,
    messageId: seeded.messageId,
    filename: "invite.ics",
    mimeType: "text/calendar",
    size: ics.length,
    r2Key,
  });
  await postMailEvents(stack.worker, {
    events: [
      {
        type: "message.created",
        orgId: org.id,
        mailboxId: inbox.id,
        threadId: seeded.threadId,
        messageId: seeded.messageId,
        folderRole: "inbox",
      },
    ],
  });
  await waitFor(
    async () =>
      (await api(rodrigo.jar, "GET", `/events?from=2026-11-01T00:00:00Z&to=2026-12-31T00:00:00Z`))
        .body?.events?.[0],
    10_000,
    { intervalMs: 100 },
  );
  return { org, rodrigo, outsider, inbox, address, threadId: seeded.threadId };
}

const KICKOFF_WEEK = { after: "2026-11-23T00:00:00Z", before: "2026-11-30T00:00:00Z" };

describe("calendar_events", () => {
  test("a connection registered before calendar:read existed still signs in asking for it, and reads the calendar", async () => {
    const { rodrigo } = await invited();
    const beforeCalendar = [
      "openid",
      "profile",
      "email",
      "offline_access",
      "mail:read",
      "mail:triage",
      "mail:draft",
      "drive:read",
      "drive:write",
      "meetings:read",
      "meetings:write",
    ];
    const agent = await connectAgent(stack.worker.url, rodrigo.jar, {
      scope: READ,
      registered: async (clientId) => {
        await stack.db
          .update(schema.oauthClients)
          .set({ scopes: beforeCalendar })
          .where(eq(schema.oauthClients.clientId, clientId));
      },
    });
    const found = await call(agent, "calendar_events", KICKOFF_WEEK);
    expect(found.events.map((e: any) => e.title)).toEqual(["Acme × Studio: kickoff"]);
  });

  test("an invitation that came by mail reaches the agent with its people, its thread and its local time", async () => {
    const { rodrigo, address, threadId } = await invited();
    const agent = await agentOf(rodrigo);
    const found = await call(agent, "calendar_events", {
      ...KICKOFF_WEEK,
      time_zone: "Europe/Madrid",
      people: ["ana@acme"],
    });
    expect(found.events).toHaveLength(1);
    const [event] = found.events;
    expect(event).toMatchObject({
      title: "Acme × Studio: kickoff",
      local_start: "2026-11-24 16:30",
      local_end: "2026-11-24 17:15",
      organizer: { address: "ana@acme.example" },
      inbox: address,
      source: "invite",
      my_response: "needs_action",
      thread_id: threadId,
    });
    expect(event.url).toContain("/calendar?date=2026-11-24&view=day");
    const thread = await call(agent, "fetch", { id: event.thread_id });
    expect(JSON.stringify(thread)).toContain(threadId);

    const none = await call(agent, "calendar_events", { ...KICKOFF_WEEK, query: "standup" });
    expect(none.events).toEqual([]);
  });

  test("a token without calendar:read is refused, not answered with mail:read alone", async () => {
    const { rodrigo } = await invited();
    const agent = await agentOf(rodrigo, "openid mail:read");
    await expect(
      agent.callTool({ name: "calendar_events", arguments: KICKOFF_WEEK }),
    ).rejects.toThrow(/calendar:read/);
  });

  test("a teammate without the inbox, and a token for another workspace, see none of its events", async () => {
    const { org, outsider, rodrigo } = await invited();
    const outsiderAgent = await agentOf(outsider);
    expect((await call(outsiderAgent, "calendar_events", KICKOFF_WEEK)).events).toEqual([]);

    const side = await stack.company(`calmcp-side-${crypto.randomUUID().slice(0, 8)}`);
    await stack.db.insert(schema.members).values({
      id: crypto.randomUUID(),
      organizationId: side.id,
      userId: rodrigo.userId,
      role: "member",
      createdAt: new Date(),
    });
    const scoped = await agentOf(rodrigo, READ, side.id);
    expect((await call(scoped, "calendar_events", KICKOFF_WEEK)).events).toEqual([]);
    const refused = await scoped.callTool({
      name: "calendar_events",
      arguments: { ...KICKOFF_WEEK, workspace: org.id },
    });
    expect(refused.isError).toBe(true);
  });
});

describe("calendar_find_times", () => {
  test("a busy hour is skipped and the slots around it are offered, in the zone asked for", async () => {
    const org = await stack.company(`calfree-${crypto.randomUUID().slice(0, 8)}`);
    const ana = await stack.member(org.id);
    const inbox = await createMailbox(
      stack.db,
      org.id,
      `ana-${crypto.randomUUID().slice(0, 6)}@studio.example`,
      "personal",
    );
    await grant(stack.db, org.id, inbox.id, ana.id);
    const calendars = await api(ana.jar, "GET", "/calendars");
    const calendarId = calendars.body.calendars[0].id;
    const day = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
    const made = await api(ana.jar, "POST", "/events", {
      calendarId,
      title: "Crossway review",
      start: `${day}T09:30:00.000Z`,
      end: `${day}T10:30:00.000Z`,
      timeZone: "UTC",
    });
    expect(made.status).toBe(201);

    const agent = await agentOf(ana);
    const free = await call(agent, "calendar_find_times", {
      duration_minutes: 60,
      time_zone: "UTC",
      after: `${day}T00:00:00Z`,
      before: `${day}T23:59:00Z`,
      day_start: "09:00",
      day_end: "12:00",
      weekdays: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"],
    });
    expect(free.slots.map((s: any) => s.local_start)).toEqual([`${day} 10:30`, `${day} 11:00`]);
    expect(free.inboxes).toEqual([inbox.address]);
    expect(free.text).toMatch(/10:30–11:30, 11:00–12:00\n\(UTC\)$/);
  });
});

describe("calendar writes", () => {
  async function ownInbox() {
    const org = await stack.company(`calwrite-${crypto.randomUUID().slice(0, 8)}`);
    const ana = await stack.member(org.id);
    const address = `ana-${crypto.randomUUID().slice(0, 6)}@studio.example`;
    const inbox = await createMailbox(stack.db, org.id, address, "personal");
    await grant(stack.db, org.id, inbox.id, ana.id);
    return { org, ana, inbox, address };
  }
  const sends = (mailboxId: string) =>
    stack.db.select().from(schema.mailActions).where(eq(schema.mailActions.mailboxId, mailboxId));
  const day = () => new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);

  test("an agent puts a meeting on the person's own calendar from a wall time in their zone, and nothing is sent", async () => {
    const { ana, inbox, address } = await ownInbox();
    const agent = await agentOf(ana, WRITE);
    const on = day();
    const made = await call(agent, "calendar_create_event", {
      title: "Crossway clients",
      start: `${on}T11:00`,
      end: `${on}T12:00`,
      time_zone: "America/Mexico_City",
    });
    expect(made.event).toMatchObject({ title: "Crossway clients", inbox: address, all_day: false });
    expect(made.event.start).toBe(`${on}T17:00:00.000Z`);
    const listed = await call(agent, "calendar_events", {
      after: `${on}T00:00:00Z`,
      before: `${on}T23:59:00Z`,
      time_zone: "America/Mexico_City",
    });
    expect(listed.events).toEqual([
      expect.objectContaining({ id: made.event.id, local_start: `${on} 11:00`, source: "omni" }),
    ]);
    expect(await sends(inbox.id)).toEqual([]);
  });

  test("an agent moves and deletes its person's own events, but never an invitation from someone else or an event with guests", async () => {
    const { ana, inbox } = await ownInbox();
    const agent = await agentOf(ana, WRITE);
    const on = day();
    const made = await call(agent, "calendar_create_event", {
      title: "Focus",
      start: `${on}T15:00:00Z`,
      end: `${on}T16:00:00Z`,
    });
    const moved = await call(agent, "calendar_update_event", {
      id: made.event.id,
      start: `${on}T18:00:00Z`,
      end: `${on}T19:30:00Z`,
    });
    expect(moved.event).toMatchObject({ start: `${on}T18:00:00.000Z`, end: `${on}T19:30:00.000Z` });

    const calendars = await api(ana.jar, "GET", "/calendars");
    const withGuests = await api(ana.jar, "POST", "/events", {
      calendarId: calendars.body.calendars[0].id,
      title: "Client call",
      start: `${on}T20:00:00.000Z`,
      end: `${on}T21:00:00.000Z`,
      guests: [{ address: "marta@client.example" }],
    });
    expect(withGuests.status).toBe(201);
    const queued = (await sends(inbox.id)).length;
    const refusedMove = await agent.callTool({
      name: "calendar_update_event",
      arguments: { id: withGuests.body.event.id, title: "Moved by an agent" },
    });
    expect(refusedMove.isError).toBe(true);
    const refusedDelete = await agent.callTool({
      name: "calendar_delete_event",
      arguments: { id: withGuests.body.event.id },
    });
    expect(refusedDelete.isError).toBe(true);
    expect((await sends(inbox.id)).length).toBe(queued);

    const { rodrigo, address } = await invited();
    const theirs = await agentOf(rodrigo, WRITE);
    const invitation = (await call(theirs, "calendar_events", KICKOFF_WEEK)).events[0];
    expect(invitation.inbox).toBe(address);
    const notOrganizer = await theirs.callTool({
      name: "calendar_update_event",
      arguments: { id: invitation.id, title: "Mine now" },
    });
    expect(notOrganizer.isError).toBe(true);

    const gone = await call(agent, "calendar_delete_event", { id: made.event.id });
    expect(gone).toMatchObject({ deleted: true, title: "Focus" });
    const left = await call(agent, "calendar_events", {
      after: `${on}T00:00:00Z`,
      before: `${on}T23:59:00Z`,
    });
    expect(left.events.map((e: any) => e.title)).toEqual(["Client call"]);
  });

  test("a token with calendar:read only is refused every write", async () => {
    const { ana } = await ownInbox();
    const agent = await agentOf(ana, READ);
    const on = day();
    await expect(
      agent.callTool({
        name: "calendar_create_event",
        arguments: { title: "Nope", start: `${on}T15:00:00Z`, end: `${on}T16:00:00Z` },
      }),
    ).rejects.toThrow(/calendar:write/);
  });
});
