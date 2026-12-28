import { THREAD_LANES, TRIAGE_AUTO_FILE_CONFIDENCE, type ThreadLane } from "@omni/contracts";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import {
  folderRole,
  mailboxAccess,
  mailboxFolders,
  mailboxes,
  members,
  messageLocations,
  messages,
  threadLabels,
  threadState,
  threads,
} from "../schema/index.ts";
import type { GrantScope } from "./grants.ts";
import { withLatest } from "./thread-preview.ts";
import { conversationCondition, messageCondition, type ThreadFilters } from "./thread-filters.ts";

export { TRIAGE_AUTO_FILE_CONFIDENCE };

export type Lane = ThreadLane;

export const LANES = THREAD_LANES;

/**
 * - `inbox`: not archived. With no lane or label, only threads holding a message someone else sent.
 * - `archive`: archived (moved out of INBOX on the server).
 * - `all`: every thread the member can see.
 * - `sent`, `trash`, `spam`: threads with a message filed in that server folder.
 */
export const THREAD_VIEWS = ["inbox", "archive", "all", "sent", "trash", "spam"] as const;
export type ThreadView = (typeof THREAD_VIEWS)[number];

export interface ThreadCursor {
  lastMessageAt: Date;
  id: string;
}

export interface ListThreadsOptions {
  mailboxId?: string;
  lane?: Lane;
  label?: string;
  labels?: string[];
  mailboxIds?: string[];
  senders?: string[];
  view?: ThreadView;
  before?: ThreadCursor;
  limit?: number;
  unread?: boolean;
  filters?: ThreadFilters;
}

function laneFilter(lane: Lane) {
  return sql`(${threads.triage} = ${lane} and (${threads.triageSource} = 'person' or ${threads.triageConfidence} >= ${TRIAGE_AUTO_FILE_CONFIDENCE}))` satisfies SQL;
}

const activeLaneSql = sql`case when ${threads.triage} in (${sql.join(
  LANES.map((lane) => sql`${lane}`),
  sql`, `,
)}) and (${threads.triageSource} = 'person' or ${threads.triageConfidence} >= ${TRIAGE_AUTO_FILE_CONFIDENCE}) then ${threads.triage} end`;

const heardFrom = sql`exists (select 1 from ${messages} mh where mh.thread_id = ${threads.id} and lower(mh.from_address) <> lower(${mailboxes.address}))`;

const myStateMatches = (filter: SQL) =>
  sql`exists (select 1 from ${threadState} s where s.thread_id = ${threads.id} and s.member_id = ${mailboxAccess.memberId} and (${filter}))`;
const filedIn = (role: (typeof folderRole.enumValues)[number]) =>
  sql`coalesce((select true from ${messages} fm join ${messageLocations} fl on fl.message_id = fm.id join ${mailboxFolders} ff on ff.id = fl.folder_id where fm.thread_id = ${threads.id} and ff.role = ${role} limit 1), false)`;

const viewFilters: Record<ThreadView, SQL[]> = {
  inbox: [eq(threads.archived, false)],
  archive: [eq(threads.archived, true)],
  all: [],
  sent: [filedIn("sent")],
  trash: [filedIn("trash")],
  spam: [filedIn("junk")],
};

function filterConditions(by: ThreadFilters) {
  const filters: SQL[] = [];
  const sender = by.from?.includes("@") ? by.from.toLowerCase() : undefined;
  if (sender) {
    filters.push(
      sql`${threads.id} in (select ms.thread_id from ${messages} ms where ms.mailbox_id = ${threads.mailboxId} and lower(ms.from_address) = ${sender})`,
    );
  }
  const matching = messageCondition("mf", by);
  if (matching) {
    filters.push(
      sql`coalesce((select true from ${messages} mf where mf.thread_id = ${threads.id} and ${matching} limit 1), false)`,
    );
  }
  const conversation = conversationCondition('"threads"', by);
  if (conversation) filters.push(conversation);
  return filters;
}

function threadListConditions(options: ListThreadsOptions, view: ThreadView) {
  const { lane, label, labels, mailboxIds, senders, before, unread, filters: by } = options;
  const filters: (SQL | undefined)[] = [
    eq(threads.mailboxId, mailboxAccess.mailboxId),
    eq(threads.orgId, members.organizationId),
    ...viewFilters[view],
  ];
  if (lane) filters.push(laneFilter(lane));
  else if (view === "inbox" && !label && !labels?.length) filters.push(heardFrom);
  if (mailboxIds?.length) filters.push(inArray(threads.mailboxId, mailboxIds));
  if (labels?.length) {
    const lanes = labels.filter((id): id is Lane => (LANES as readonly string[]).includes(id));
    const own = labels.filter((id) => !lanes.includes(id as Lane));
    const anyOf = [
      ...lanes.map(laneFilter),
      ...(own.length
        ? [
            sql`exists (select 1 from ${threadLabels} tl where tl.thread_id = ${threads.id} and tl.label_id in (${sql.join(
              own.map((id) => sql`${id}`),
              sql`, `,
            )}) and tl.member_id = ${mailboxAccess.memberId})`,
          ]
        : []),
    ];
    filters.push(sql`(${sql.join(anyOf, sql` or `)})`);
  }
  if (senders?.length) {
    const addresses = sql.join(
      senders.map((address) => sql`${address.toLowerCase()}`),
      sql`, `,
    );
    filters.push(
      sql`${threads.id} in (select ms.thread_id from ${messages} ms where ms.mailbox_id = ${threads.mailboxId} and lower(ms.from_address) in (${addresses}))`,
    );
  }
  if (label) {
    filters.push(
      sql`exists (select 1 from ${threadLabels} tl where tl.thread_id = ${threads.id} and tl.label_id = ${label} and tl.member_id = ${mailboxAccess.memberId})`,
    );
  }
  if (unread) filters.push(sql`not ${myStateMatches(sql`s.read`)}`);
  if (by) filters.push(...filterConditions(by));
  if (before) {
    filters.push(
      sql`(${threads.lastMessageAt}, ${threads.id}) < (${before.lastMessageAt.toISOString()}::timestamptz, ${before.id})`,
    );
  }
  return filters;
}

export function inboxViewQueries({
  db,
  isGrantee,
  threadGrant,
  threadOrg,
  myState,
  rowFields,
}: GrantScope) {
  return {
    async listThreads(options: ListThreadsOptions = {}) {
      const { mailboxId, view = "inbox", limit = 50 } = options;
      const candidates = db
        .select({ id: threads.id, lastMessageAt: threads.lastMessageAt })
        .from(threads)
        .where(and(...threadListConditions(options, view)))
        .orderBy(desc(threads.lastMessageAt), desc(threads.id))
        .limit(limit)
        .as("candidates");
      const page = db
        .select({
          id: candidates.id,
          lastMessageAt: candidates.lastMessageAt,
          memberId: mailboxAccess.memberId,
        })
        .from(mailboxAccess)
        .innerJoin(members, eq(members.id, mailboxAccess.memberId))
        .innerJoin(mailboxes, eq(mailboxes.id, mailboxAccess.mailboxId))
        .crossJoinLateral(candidates)
        .where(
          and(
            isGrantee(mailboxAccess.memberId),
            mailboxId ? eq(mailboxAccess.mailboxId, mailboxId) : undefined,
          ),
        )
        .orderBy(desc(candidates.lastMessageAt), desc(candidates.id))
        .limit(limit)
        .as("page");
      const labelIds = sql<
        string[]
      >`(select coalesce(array_agg(tl.label_id order by tl.created_at, tl.label_id), '{}'::text[]) from ${threadLabels} tl where tl.thread_id = ${threads.id} and tl.member_id = ${page.memberId})`.as(
        "labels",
      );
      const lane = sql<Lane | null>`${activeLaneSql}`.as("lane");
      const rows = await db
        .select({ ...rowFields, labels: labelIds, lane })
        .from(page)
        .innerJoin(threads, eq(threads.id, page.id))
        .leftJoin(
          threadState,
          and(eq(threadState.threadId, page.id), eq(threadState.memberId, page.memberId)),
        )
        .orderBy(desc(page.lastMessageAt), desc(page.id));
      return rows.map((row) => ({ ...withLatest(row), unread: !row.read }));
    },

    async listSenders({ q, limit = 20 }: { q?: string; limit?: number } = {}) {
      const address = sql<string>`lower(${messages.fromAddress})`;
      const pattern = `%${(q ?? "").toLowerCase().replace(/[\\%_]/g, "\\$&")}%`;
      return db
        .select({
          address,
          name: sql<string | null>`max(${messages.fromName})`,
          count: sql<number>`(count(*))::int`,
        })
        .from(messages)
        .innerJoin(threads, eq(threads.id, messages.threadId))
        .innerJoin(...threadGrant)
        .innerJoin(...threadOrg)
        .where(
          q
            ? sql`(${address} like ${pattern} or lower(coalesce(${messages.fromName}, '')) like ${pattern})`
            : undefined,
        )
        .groupBy(address)
        .orderBy(sql`count(*) desc`, address)
        .limit(limit);
    },

    async counts() {
      const heard = db
        .select({ threadId: messages.threadId })
        .from(messages)
        .where(
          and(
            eq(messages.threadId, threads.id),
            sql`lower(${messages.fromAddress}) <> lower(${mailboxes.address})`,
          ),
        )
        .limit(1)
        .as("heard");
      const inbox = sql`${heard.threadId} is not null`;
      const unread = sql`coalesce(${threadState.read}, false) = false`;
      const count = (filter: SQL) => sql<number>`(count(*) filter (where ${filter}))::int`;
      return db
        .select({
          orgId: threads.orgId,
          mailboxId: threads.mailboxId,
          inbox: count(inbox),
          unread: count(and(inbox, unread)!),
          lanes: sql<Record<Lane, number>>`jsonb_build_object(${sql.join(
            LANES.map((lane) => sql`${lane}::text, ${count(laneFilter(lane))}`),
            sql`, `,
          )})`,
        })
        .from(threads)
        .innerJoin(...threadGrant)
        .innerJoin(...threadOrg)
        .innerJoin(mailboxes, eq(mailboxes.id, threads.mailboxId))
        .leftJoin(threadState, myState)
        .leftJoinLateral(heard, sql`true`)
        .where(eq(threads.archived, false))
        .groupBy(threads.orgId, threads.mailboxId);
    },
  };
}
