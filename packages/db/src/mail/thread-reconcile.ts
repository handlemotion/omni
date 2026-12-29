import { sql, type SQL } from "drizzle-orm";
import type { Db } from "../client.ts";
import {
  mailboxAccess,
  mailboxes,
  mailboxFolders,
  mailActions,
  messageLocations,
  messages,
  threadState,
  threads,
} from "../schema/index.ts";
import { queueThreadsChanged } from "./pending-mail-events.ts";

/**
 * Brings the threads of these messages (`messageIds`: a list of ids or a query selecting them) in
 * line with their IMAP copies:
 *
 * - Archived: a copy in INBOX means not archived; otherwise a copy in the archive, trash or junk
 *   folder means archived (out of the inbox: deleted or junked mail is not waiting for an answer).
 *   A thread with none of these (Sent only, another folder, or mid-move) keeps its state.
 * - Read, on personal mailboxes other than Google accounts: read when every copy has `\Seen`, for
 *   every member with access, except one whose read or unread is still queued for the mail host
 *   (its `\Seen` is older than that choice). Shared mailboxes keep read per person in Postgres
 *   and never look at `\Seen`.
 * - Done, on Google accounts: Gmail's read is Wok's Done. Every copy `\Seen` means
 *   done (and read, and out of Later); otherwise a done thread is back in the Inbox, unread.
 *   Wok's own read state is not derived from Gmail: only `arrivedUnseen` (the first copy of a
 *   message, which Gmail shows unread) turns a thread unread.
 *
 * `report` queues `threads.changed` for the threads whose state changed. Returns how many did.
 */
export async function reconcileThreads(
  db: Pick<Db, "execute" | "insert" | "select">,
  messageIds: SQL,
  report = true,
  arrivedUnseen = false,
) {
  const summary = sql`
    select m.thread_id,
      bool_or(f.role = 'inbox') as in_inbox,
      bool_or(f.role in ('archive', 'trash', 'junk')) as filed,
      bool_and(${"\\Seen"}::text = any(l.flags)) as seen
    from ${messages} m
    join ${messageLocations} l on l.message_id = m.id
    join ${mailboxFolders} f on f.id = l.folder_id
    where m.thread_id in (select thread_id from ${messages} where id in (${messageIds}))
    group by m.thread_id`;
  const archived = await db.execute(sql`
    update ${threads} t set archived = not s.in_inbox, updated_at = now()
    from (${summary}) s
    where t.id = s.thread_id and (s.in_inbox or s.filed) and t.archived = s.in_inbox
    returning t.id`);
  const read = await db.execute(sql`
    insert into ${threadState} (org_id, thread_id, member_id, read)
    select t.org_id, t.id, a.member_id, s.seen
    from (${summary}) s
    join ${threads} t on t.id = s.thread_id
    join ${mailboxes} mb on mb.id = t.mailbox_id and mb.kind = 'personal' and mb.provider not in ('gmail', 'microsoft', 'icloud')
    join ${mailboxAccess} a on a.mailbox_id = t.mailbox_id
    where not exists (
      -- A read or unread the member set in Wok whose flag write has not reached the mail host
      -- yet: the copies' \Seen predates it, so it must not undo it.
      select 1 from ${mailActions} pa
      join ${mailboxFolders} pf on pf.mailbox_id = pa.mailbox_id
        and pf.path = pa.payload->>'folder' and pf.uidvalidity::text = pa.payload->>'uidValidity'
      join ${messageLocations} pl on pl.folder_id = pf.id
        and (pa.payload->'uids') @> jsonb_build_array(pl.imap_uid)
      join ${messages} pm on pm.id = pl.message_id and pm.thread_id = t.id
      where pa.org_id = t.org_id and pa.mailbox_id = t.mailbox_id and pa.member_id = a.member_id
        and pa.status in ('pending', 'running') and pa.kind in ('mark_read', 'mark_unread')
    )
    on conflict (thread_id, member_id) do update set read = excluded.read, updated_at = now()
    where ${threadState}.read is distinct from excluded.read
    returning thread_id as id, read, xmax = 0 as inserted`);
  const done = await db.execute(sql`
    insert into ${threadState} (org_id, thread_id, member_id, read, done_through)
    select t.org_id, t.id, a.member_id, true, t.last_message_at
    from (${summary}) s
    join ${threads} t on t.id = s.thread_id
    join ${mailboxes} mb on mb.id = t.mailbox_id and mb.provider in ('gmail', 'microsoft', 'icloud')
    join ${mailboxAccess} a on a.mailbox_id = t.mailbox_id
    where s.seen
    on conflict (thread_id, member_id) do update
      set read = true, done_through = excluded.done_through, snoozed_until = null, updated_at = now()
    where ${threadState}.done_through is null
      or ${threadState}.done_through < excluded.done_through
    returning thread_id as id`);
  const reopened = await db.execute(sql`
    update ${threadState} ts set done_through = null, read = false, updated_at = now()
    from (${summary}) s
    join ${threads} t on t.id = s.thread_id
    join ${mailboxes} mb on mb.id = t.mailbox_id and mb.provider in ('gmail', 'microsoft', 'icloud')
    where ts.thread_id = t.id and not s.seen
      and ((ts.done_through >= t.last_message_at and not exists (
        -- An unread copy still waiting for Wok's Done write is stale, even when another
        -- folder has already synced. Match the folder generation as well as the UID.
        select 1 from ${mailActions} a
        join ${mailboxFolders} f on f.mailbox_id = a.mailbox_id
          and f.path = a.payload->>'folder' and f.uidvalidity::text = a.payload->>'uidValidity'
        join ${messageLocations} l on l.folder_id = f.id
          and (a.payload->'uids') @> jsonb_build_array(l.imap_uid)
        join ${messages} m on m.id = l.message_id and m.thread_id = t.id
        where a.org_id = t.org_id and a.mailbox_id = t.mailbox_id and a.member_id = ts.member_id
          and a.status in ('pending', 'running') and a.kind = 'mark_read'
          and a.payload @> '{"done":true}'::jsonb
          and not (${"\\\\Seen"}::text = any(l.flags))
      )) or (${arrivedUnseen}::boolean and ts.read and exists (
        -- Indexed since the member last touched the thread. A copy found again after a folder
        -- reset is the first location of a message they may have opened since: not new mail.
        select 1 from ${messages} n where n.id in (${messageIds}) and n.created_at > ts.updated_at
      )))
    returning ts.thread_id as id`);
  type ReadRow = { id: string; read: boolean; inserted: boolean };
  const changed = [
    ...(archived as unknown as { id: string }[]),
    ...(read as unknown as ReadRow[]).filter((row) => row.read || !row.inserted),
    ...(done as unknown as { id: string }[]),
    ...(reopened as unknown as { id: string }[]),
  ];
  const threadIds = [...new Set(changed.map((row) => row.id))];
  if (report) await queueThreadsChanged(db, threadIds);
  return threadIds.length;
}
