# Wok modules: the tools a company runs on

Nov 16, 2026 · Draft for review · Extends `docs/spec/v1.md`

## Wok is mail only (Dec 28, 2026)

Mail is the product. Nobody used the calendar, and other tools do meetings better, so the web app,
the iOS app and `/mcp` have Mail and nothing else. The rest is dormant: it may come back as
separate apps with their own address, the way Google Workspace splits its own, never as modules in
Mail.

| Part                    | Web                                                              | iOS                                                                      | `/mcp`      | Worker, database  |
| ----------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------- | ----------------- |
| Drive, docs, pages      | Removed. Links already shared (`/s/…`, `/sign/…`) still open     | Removed, with Save to Drive. Shared links (`/s/…`) still open            | Tools gone  | Kept as they were |
| Calendar, tasks         | Removed. `.ics` attachments stay downloadable                    | Removed                                                                  | Tools gone  | Removed           |
| Meetings                | Removed                                                          | Removed                                                                  | Tools gone  | Removed           |
| CRM                     | Removed                                                          | Never there                                                              | Tools gone  | Removed           |
| Talk (team messages)    | Removed                                                          | Never there                                                              | Never there | Kept as they were |
| The Notifications inbox | Removed. New mail still shows a desktop notification             | Removed. New mail still sends a push notification                        | Never there | Kept as they were |

Old links to a removed page open the Inbox. No data was deleted. What follows is the design the
dormant parts were built to.

## Summary

Wok brings mail, files, calendar and meetings together in one workspace, with one sign-in
and one bill. Each tool is a **module**. Modules share a platform and connect through their
public interfaces.

## Where each module is

| Module           | What it is                                              | State (Nov 16, 2026)                                      |
| ---------------- | ------------------------------------------------------- | --------------------------------------------------------- |
| Mail             | Inboxes, shared inboxes, AI triage, MCP                 | In production                                             |
| Storage          | My files, Shared, sharing by address and by link        | 5 of 6 layers merged (#296 to #304); the web screens left |
| Calendar         | Month, week and day views, invitations from mail, tasks | Specified: `docs/spec/calendar.md`                        |
| Meetings         | Recordings, transcripts with names, notes and actions   | Specified: `docs/spec/meetings.md`                        |

## Principles

- One platform, many modules. One Worker, one database, one sign-in, one bill.
- A module's tables are its own. Everything else reaches them through its doors.
- Modules link by reference and by address, never by copying each other's rows.
- A link never shows a person something they could not already open.
- Every module works on a self-hosted install with no new required service.
- Small first. A module ships its smallest useful form, shaped so the rest is additive.

## The shape of a module

Storage has a schema and a surface in `@omni/db`, a wire contract in `@omni/contracts`, and
routes and jobs in the Worker. Each module keeps database implementation behind its surface.
Mail predates it and moved into it in place: its tables keep their names.

## What is shared

Shared today, and used as is by every module:

- **People and workspaces**: users, members, Personal spaces, session scope (`@omni/auth`).
- **The doors**: `forMember` and `forUser`, one property per module.
- **The plan**: the read-only gate denies every write by default, so a new module's routes are
  covered without listing them.
- **Realtime, queue, crons, rate limits, system mail, request tracing** in the Worker.
- **The agent door**: `/mcp` and its OAuth scopes.
- **The typed client**: a new route shows up in `@omni/client` by itself.
- **API conventions**, already written in `contracts/src/storage.ts`: ISO 8601 dates, sizes in
  bytes, opaque cursors, errors as `{ error, code }`. Money is a minor-unit integer plus a
  currency code.

Becomes shared with this work:

- **Addresses and domains**: one normaliser in `@omni/mail-core`, moved out of
  `@omni/db/customers.ts`. Mail, Storage grants and the helpdesk must agree on what
  "the same address" and "a company's domain" mean.
- **The module list**: `apps/worker/src/modules.ts`, where a module registers its minute and
  daily jobs and what it does when a member is removed or a workspace is deleted. Today
  `index.ts` and `@omni/auth` name Storage by hand.
- **The boundary check**: `scripts/check-modules.mjs`.

Stays separate on purpose: the two upload paths. Mail stages attachments for a send in the mail
bucket; Storage uploads in parts to its own. They meet in the "attach from Storage" link below,
not before.

## How modules enrich each other

The join key is the email address, and for companies the domain. Nothing below needs a sync
job, and each row is a reference, read through the far side's door.

| Link                  | What a person sees                                                                                   | How                                                                                                       | When          |
| --------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------- |
| Every module → agents | Your agent searches and updates records beside your mail.                                            | MCP tools per module                                                                                      | With each     |
| Mail → Storage        | Save an attachment to Storage.                                                                       | A Worker route calling both doors; the bytes are copied, since mail objects can be rebuilt                | Storage  |
| Storage → Mail        | Attach a file from Storage; send a large file as a link.                                             | Compose accepts a Storage node as an attachment source; Storage's share link                              | Storage  |
| Calendar → Meetings   | Record a meeting from its event; its attendees name the speakers and its notes doc gets the notes.   | Meetings reads the event and the notes doc through the calendar's surface                                 | With Meetings |
| Every module → search | One search box over mail, files and records.                                                         | Each module's surface offers a search; the Worker merges them                                             | Later         |

## DAV

Purelymail offers WebDAV, CardDAV and CalDAV at no extra cost, so it was the first thing to
check as a way to connect the modules. It is not that, and Purelymail's own documentation says
why:

- **WebDAV** caps a file at 50 MB and knows nothing of sharing, links or quotas. Storage stays
  on R2.
- **CalDAV** is the right way to sync the host's own calendar, used the way mail uses IMAP: the
  host holds the events and Postgres is an index we can rebuild. Purelymail implements only the
  basic RFC, so it needs a spike. Calendar starts from invitations in mail instead (iMIP), which
  every host already carries; CalDAV is its second source (`docs/spec/calendar.md`).

Any DAV client lives in `apps/mail`, the only code that holds mailbox passwords.

## Plan

Each line is one PR. Nothing is destructive, and every layer works beside the previous version
of everything it touches.

**Now**

| #   | Layer                                                                                            | Module   | Depends on |
| --- | ------------------------------------------------------------------------------------------------ | -------- | ---------- |
| 0   | These documents                                                                                  |          |            |
| P1  | `scripts/check-modules.mjs` and its unit test; the AGENTS.md text, once approved                 | platform | 0          |
| P2  | The address and domain normaliser moves to `@omni/mail-core`                                     | platform | 0          |
| M1  | Mail: `thread_participants`, `threadsWith`, the backfill                                         | mail     | P2         |
| S1  | Storage: the file lock                                                                           | storage  | 0          |

- M1 and S1 change modules that have other owners. Each is its own PR on `main`, small and
  useful alone, and is coordinated with whoever holds that module's open stack. Storage's
  remaining layer (the web screens) is untouched by any of this.

**Next, in the order we would take them**

1. Opt-in mail sharing and the interaction facts it allows ("last contacted").
2. Custom fields, then saved views.
3. Mail ↔ Storage: save an attachment, attach from Storage.
4. Storage's Worker files move into the module layout; mail's follow when quiet.
5. The client dashboard and signing, once its open points are answered.
6. Tasks, imports (CSV, Attio), CardDAV export, the CalDAV spike for Calendar.

## Risks and open questions

| Risk                                                       | Why it matters                                     | Answer                                                                                        |
| ---------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Modules in one Worker grow it past a size or startup limit | A deploy fails for every module at once.           | Watch the bundle in CI. A module's surface can move behind a service binding.                 |
| The boundary check is skipped "just this once"             | Access gets decided in two places.                 | It runs in `pnpm check`, and CI requires it. Debt is a list that only shrinks.                |
| Two module stacks both add a migration                     | Drizzle's journal conflicts.                       | The later layer regenerates. Never hand-merged.                                               |
| Everyone sees every record                                 | Fine at five people, wrong at fifty.               | Named as the first change a larger customer asks for.                                         |

**Open questions**


## CRM, Calendar and Meetings retirement

The CRM, Calendar (including Google Calendar sync, `/book/…` and email RSVP cards), and Meetings
modules have been removed along with their backend code, routes, jobs, contracts, and database
tables (`crm_*`, `mailbox_crm_sharing`, `calendar_*`, `meetings_*`). Drive files, teamspaces, mail
forwarding (for external CRMs), Drive signing requests, and `talk` continue to use their existing
modules. `.ics` attachments on emails remain downloadable. The `meeting_minutes` value in the
`usage_meter` enum and plan definitions is retained to avoid a destructive enum rebuild.
