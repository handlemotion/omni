import { eq, inArray, sql } from "drizzle-orm";
import {
  attachments,
  listUnsubscribes,
  mailboxAccess,
  mailboxes,
  messages,
  threadState,
  threads,
} from "../schema/index.ts";
import type { GrantScope } from "./grants.ts";

export interface ThreadStatePatch {
  read: boolean;
}

type AttachmentRow = typeof attachments.$inferSelect;
type MessageRow = Omit<typeof messages.$inferSelect, "searchVector"> & {
  unsubscribed: boolean;
  attachments: AttachmentRow[];
};

type RawAttachment = Omit<AttachmentRow, "createdAt"> & { createdAt: string };
type RawMessage = Omit<
  MessageRow,
  "sentAt" | "workflowAppliedAt" | "createdAt" | "updatedAt" | "attachments"
> & {
  sentAt: string;
  workflowAppliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  attachments: RawAttachment[];
};

const toDate = (value: string | Date) => (value instanceof Date ? value : new Date(value));
const toNullableDate = (value: string | Date | null) => (value === null ? null : toDate(value));

function hydrateMessage(raw: RawMessage) {
  return {
    ...raw,
    sentAt: toDate(raw.sentAt),
    workflowAppliedAt: toNullableDate(raw.workflowAppliedAt),
    createdAt: toDate(raw.createdAt),
    updatedAt: toDate(raw.updatedAt),
    attachments: raw.attachments.map((file) => ({ ...file, createdAt: toDate(file.createdAt) })),
  } satisfies MessageRow;
}

const threadMessagesSql = sql<RawMessage[]>`coalesce((
  select jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'orgId', m.org_id,
      'mailboxId', m.mailbox_id,
      'threadId', m.thread_id,
      'folderId', m.folder_id,
      'imapUid', m.imap_uid,
      'messageIdHeader', m.message_id_header,
      'inReplyTo', m.in_reply_to,
      'references', m.references,
      'subject', m.subject,
      'fromName', m.from_name,
      'fromAddress', m.from_address,
      'to', m.to,
      'cc', m.cc,
      'sentAt', m.sent_at,
      'r2Key', m.r2_key,
      'htmlR2Key', m.html_r2_key,
      'cleanText', m.clean_text,
      'remoteImageCount', m.remote_image_count,
      'forwarded', m.forwarded,
      'listUnsubscribe', m.list_unsubscribe,
      'listUnsubscribeOneClick', m.list_unsubscribe_one_click,
      'notifyPending', m.notify_pending,
      'automated', m.automated,
      'verificationCode', m.verification_code,
      'workflowAppliedAt', m.workflow_applied_at,
      'sentByMemberId', m.sent_by_member_id,
      'createdAt', m.created_at,
      'updatedAt', m.updated_at,
      'unsubscribed', coalesce(m.sent_at <= lu.unsubscribed_at, false),
      'attachments', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', a.id,
            'orgId', a.org_id,
            'messageId', a.message_id,
            'filename', a.filename,
            'mimeType', a.mime_type,
            'size', a.size,
            'r2Key', a.r2_key,
            'inline', a.inline,
            'contentId', a.content_id,
            'createdAt', a.created_at
          )
        )
        from ${attachments} a
        where a.message_id = m.id
      ), '[]'::jsonb)
    )
    order by m.sent_at, m.id
  )
  from ${messages} m
  left join ${listUnsubscribes} lu
    on lu.mailbox_id = m.mailbox_id
    and lu.sender = lower(m.from_address)
  where m.thread_id = ${threads.id}
    and m.mailbox_id = ${threads.mailboxId}
    and m.org_id = ${threads.orgId}
), '[]'::jsonb)`;

export function threadDetailQueries({
  db,
  threadGrant,
  threadOrg,
  myState,
  threadFields,
}: GrantScope) {
  async function getThreads(threadIds: readonly string[]) {
    if (threadIds.length === 0) return [];
    const ids = [...new Set(threadIds)];
    const threadRows = await db
      .select({
        ...threadFields,
        mailboxAddress: mailboxes.address,
        mailboxKind: mailboxes.kind,
        messages: threadMessagesSql,
      })
      .from(threads)
      .innerJoin(...threadGrant)
      .innerJoin(...threadOrg)
      .innerJoin(mailboxes, eq(mailboxes.id, threads.mailboxId))
      .leftJoin(threadState, myState)
      .where(inArray(threads.id, ids));
    const byId = new Map(threadRows.map((thread) => [thread.id, thread]));
    return ids.flatMap((id) => {
      const thread = byId.get(id);
      if (!thread) return [];
      return [
        {
          ...thread,
          messages: thread.messages.map(hydrateMessage),
        },
      ];
    });
  }

  return {
    getThreads,

    async getThread(threadId: string) {
      const [thread] = await getThreads([threadId]);
      return thread ?? null;
    },

    async setThreadState(threadId: string, patch: ThreadStatePatch) {
      const [row] = await db
        .insert(threadState)
        .select(
          db
            .select({
              orgId: threads.orgId,
              threadId: threads.id,
              memberId: mailboxAccess.memberId,
              read: sql`${patch.read}::boolean`.as("read"),
              snoozedUntil: sql`null::timestamptz`.as("snoozed_until"),
              doneThrough: sql`null::timestamptz`.as("done_through"),
              updatedAt: sql`now()`.as("updated_at"),
            })
            .from(threads)
            .innerJoin(...threadGrant)
            .innerJoin(...threadOrg)
            .where(eq(threads.id, threadId)),
        )
        .onConflictDoUpdate({
          target: [threadState.threadId, threadState.memberId],
          set: { read: sql`excluded.read`, updatedAt: sql`now()` },
        })
        .returning({
          orgId: threadState.orgId,
          mailboxId: sql<string>`(select ${threads.mailboxId} from ${threads} where ${threads.id} = ${threadState.threadId})`,
          read: threadState.read,
        });
      return row ?? null;
    },
  };
}
