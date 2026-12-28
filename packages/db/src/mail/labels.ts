import { AI_LABELS, type LabelColor, type LabelIcon, type MailLabel } from "@omni/contracts";
import { and, asc, desc, eq, exists, inArray, isNull, notExists, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import type { Db } from "../client.ts";
import { isUniqueViolation } from "../pg.ts";
import {
  attachments,
  labels,
  mailboxAccess,
  mailboxFolders,
  members,
  messageLocations,
  messages,
  threadLabelDismissals,
  threadLabels,
  threads,
} from "../schema/index.ts";
import { grantFor } from "./member-mail.ts";

const labelColumns = {
  id: labels.id,
  name: labels.name,
  description: labels.description,
  color: labels.color,
  icon: labels.icon,
  parentId: labels.parentId,
};

type LabelRow = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string;
  parentId: string | null;
};

const cleanDescription = (value: string | null | undefined) => {
  if (value === undefined) return undefined;
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const custom = (row: LabelRow) =>
  ({
    ...row,
    color: row.color as LabelColor,
    icon: row.icon as LabelIcon,
    kind: "custom",
  }) satisfies MailLabel;

const fail = (error: "not_found" | "parent" | "conflict") => ({ error });

/** The AI labels, then the member's own: each top-level label by name, its children after it. */
export async function listLabels(db: Db, memberId: string) {
  const rows = await db
    .select(labelColumns)
    .from(labels)
    .where(eq(labels.memberId, memberId))
    .orderBy(asc(sql`lower(${labels.name})`), asc(labels.id));
  const top = rows.filter((row) => !row.parentId);
  const own = top.flatMap((parent) => [
    parent,
    ...rows.filter((row) => row.parentId === parent.id),
  ]);
  return [
    ...AI_LABELS.map((label) => ({ ...label, parentId: null, kind: "ai" as const })),
    ...own.map(custom),
  ];
}

async function isTopLevel(db: Db, memberId: string, parentId: string) {
  const [row] = await db
    .select({ id: labels.id })
    .from(labels)
    .where(and(eq(labels.id, parentId), eq(labels.memberId, memberId), isNull(labels.parentId)));
  return !!row;
}

export type LabelWrite =
  | { label: MailLabel; created: boolean }
  | { error: "not_found" | "parent" | "conflict" };

/**
 * Makes one of the member's labels, or answers the one already named so under the same parent
 * (ignoring case), so a retry makes nothing new.
 */
export async function createLabel(
  db: Db,
  memberId: string,
  input: {
    name: string;
    description?: string | null | undefined;
    color?: LabelColor | undefined;
    icon?: LabelIcon | undefined;
    parentId?: string | null | undefined;
  },
) {
  const [member] = await db
    .select({ orgId: members.organizationId })
    .from(members)
    .where(eq(members.id, memberId));
  if (!member) return fail("not_found");
  const parentId = input.parentId ?? null;
  if (parentId && !(await isTopLevel(db, memberId, parentId))) return fail("parent");
  const description = cleanDescription(input.description);
  const [made] = await db
    .insert(labels)
    .values({
      id: uuidv7(),
      orgId: member.orgId,
      memberId,
      name: input.name,
      ...(description !== undefined ? { description } : {}),
      color: input.color ?? "gray",
      ...(input.icon ? { icon: input.icon } : {}),
      parentId,
    })
    .onConflictDoNothing()
    .returning(labelColumns);
  if (made) return { label: custom(made), created: true };
  const [existing] = await db
    .select(labelColumns)
    .from(labels)
    .where(
      and(
        eq(labels.memberId, memberId),
        sql`coalesce(${labels.parentId}, '') = ${parentId ?? ""}`,
        sql`lower(${labels.name}) = lower(${input.name})`,
      ),
    );
  return existing ? { label: custom(existing), created: false } : fail("conflict");
}

/** Renames, recolours or moves one of the member's labels, or changes its icon or criteria. */
export async function updateLabel(
  db: Db,
  memberId: string,
  labelId: string,
  patch: {
    name?: string | undefined;
    description?: string | null | undefined;
    color?: LabelColor | undefined;
    icon?: LabelIcon | undefined;
    parentId?: string | null | undefined;
  },
) {
  if (patch.parentId) {
    if (patch.parentId === labelId || !(await isTopLevel(db, memberId, patch.parentId))) {
      return fail("parent");
    }
    const [child] = await db
      .select({ id: labels.id })
      .from(labels)
      .where(eq(labels.parentId, labelId))
      .limit(1);
    if (child) return fail("parent");
  }
  const description = cleanDescription(patch.description);
  try {
    const [row] = await db
      .update(labels)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(patch.color !== undefined ? { color: patch.color } : {}),
        ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(labels.id, labelId), eq(labels.memberId, memberId)))
      .returning(labelColumns);
    return row ? { label: custom(row), created: false } : fail("not_found");
  } catch (error) {
    if (isUniqueViolation(error)) return fail("conflict");
    throw error;
  }
}

/** Deletes one of the member's labels, its children and every thread's mark of them. */
export async function deleteLabel(db: Db, memberId: string, labelId: string) {
  const rows = await db
    .delete(labels)
    .where(and(eq(labels.id, labelId), eq(labels.memberId, memberId)))
    .returning({ id: labels.id });
  return rows.length > 0;
}

/**
 * Puts one of the member's labels on a thread they can see, or takes it off, which also keeps the
 * AI from putting it back. Absolute, so a retry changes nothing. The thread's labels for the member after it, with where the thread is,
 * or null when the label or the thread is not theirs.
 */
export async function setThreadLabel(
  db: Db,
  memberId: string,
  threadId: string,
  labelId: string,
  on: boolean,
) {
  return db.transaction(async (tx) => {
    const [thread] = await tx
      .select({ orgId: threads.orgId, mailboxId: threads.mailboxId })
      .from(threads)
      .where(
        and(
          eq(threads.id, threadId),
          exists(grantFor(db, memberId, threads.mailboxId, threads.orgId)),
        ),
      );
    const [label] = await tx
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.id, labelId), eq(labels.memberId, memberId)));
    if (!thread || !label) return null;
    if (on) {
      await tx
        .delete(threadLabelDismissals)
        .where(
          and(
            eq(threadLabelDismissals.threadId, threadId),
            eq(threadLabelDismissals.labelId, labelId),
          ),
        );
      await tx
        .insert(threadLabels)
        .values({ orgId: thread.orgId, threadId, labelId, memberId })
        .onConflictDoNothing();
    } else {
      await tx
        .insert(threadLabelDismissals)
        .values({ orgId: thread.orgId, threadId, labelId, memberId })
        .onConflictDoNothing();
      await tx
        .delete(threadLabels)
        .where(and(eq(threadLabels.threadId, threadId), eq(threadLabels.labelId, labelId)));
    }
    const marks = await tx
      .select({ labelId: threadLabels.labelId })
      .from(threadLabels)
      .where(and(eq(threadLabels.threadId, threadId), eq(threadLabels.memberId, memberId)))
      .orderBy(asc(threadLabels.createdAt), asc(threadLabels.labelId));
    return { ...thread, labels: marks.map((mark) => mark.labelId) };
  });
}

/** One of the member's labels with its parent name and criteria, or null when missing/foreign. */
export async function getLabelForBackfill(db: Db, memberId: string, labelId: string) {
  const parent = alias(labels, "parent");
  const [row] = await db
    .select({
      id: labels.id,
      orgId: labels.orgId,
      memberId: labels.memberId,
      name: labels.name,
      parent: parent.name,
      description: labels.description,
    })
    .from(labels)
    .leftJoin(parent, eq(parent.id, labels.parentId))
    .where(and(eq(labels.id, labelId), eq(labels.memberId, memberId)))
    .limit(1);
  return row ?? null;
}

/**
 * The member's newest threads eligible for backfilling `labelId`: accessible via `mailbox_access`,
 * not in Trash or Junk, not already bearing the label, and not previously dismissed from it.
 */
export async function threadsForLabelBackfill(
  db: Db,
  memberId: string,
  labelId: string,
  options: { limit?: number } = {},
) {
  const limit = options.limit ?? 200;
  const inTrashOrJunk = db
    .select({ one: sql`1` })
    .from(messages)
    .innerJoin(messageLocations, eq(messageLocations.messageId, messages.id))
    .innerJoin(mailboxFolders, eq(mailboxFolders.id, messageLocations.folderId))
    .where(and(eq(messages.threadId, threads.id), inArray(mailboxFolders.role, ["trash", "junk"])));
  const alreadyMarked = (marks: typeof threadLabels | typeof threadLabelDismissals) =>
    db
      .select({ one: sql`1` })
      .from(marks)
      .where(and(eq(marks.threadId, threads.id), eq(marks.labelId, labelId)));

  const threadRows = await db
    .select({
      id: threads.id,
      mailboxId: threads.mailboxId,
      lastMessageAt: threads.lastMessageAt,
    })
    .from(threads)
    .innerJoin(
      mailboxAccess,
      and(
        eq(mailboxAccess.mailboxId, threads.mailboxId),
        eq(mailboxAccess.orgId, threads.orgId),
        eq(mailboxAccess.memberId, memberId),
      ),
    )
    .where(
      and(
        notExists(inTrashOrJunk),
        notExists(alreadyMarked(threadLabels)),
        notExists(alreadyMarked(threadLabelDismissals)),
      ),
    )
    .orderBy(desc(threads.lastMessageAt), desc(threads.id))
    .limit(limit);

  if (threadRows.length === 0) return [];
  const threadIds = threadRows.map((row) => row.id);
  const latestRows = await db
    .selectDistinctOn([messages.threadId], {
      threadId: messages.threadId,
      messageId: messages.id,
      subject: messages.subject,
      fromName: messages.fromName,
      fromAddress: messages.fromAddress,
      to: messages.to,
      sentAt: messages.sentAt,
      cleanText: messages.cleanText,
    })
    .from(messages)
    .where(inArray(messages.threadId, threadIds))
    .orderBy(messages.threadId, desc(messages.sentAt), desc(messages.id));

  const messageIds = latestRows.map((row) => row.messageId);
  const fileRows = messageIds.length
    ? await db
        .select({ messageId: attachments.messageId, filename: attachments.filename })
        .from(attachments)
        .where(and(inArray(attachments.messageId, messageIds), eq(attachments.inline, false)))
    : [];
  const filesByMessage = new Map<string, string[]>();
  for (const file of fileRows) {
    const list = filesByMessage.get(file.messageId) ?? [];
    list.push(file.filename);
    filesByMessage.set(file.messageId, list);
  }
  const latestByThread = new Map(latestRows.map((row) => [row.threadId, row]));
  return threadRows.flatMap((thread) => {
    const latest = latestByThread.get(thread.id);
    if (!latest) return [];
    return [
      {
        id: thread.id,
        mailboxId: thread.mailboxId,
        subject: latest.subject,
        from: { name: latest.fromName, address: latest.fromAddress },
        to: latest.to.map((r) => (r.name ? `${r.name} <${r.address}>` : r.address)),
        sentAt: latest.sentAt,
        attachments: filesByMessage.get(latest.messageId) ?? [],
        excerpt: latest.cleanText,
      },
    ];
  });
}
