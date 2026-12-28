import { AI_LABELS, type LabelColor, type LabelIcon, type MailLabel } from "@omni/contracts";
import { and, asc, eq, exists, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "../client.ts";
import { isUniqueViolation } from "../pg.ts";
import { labels, members, threadLabelDismissals, threadLabels, threads } from "../schema/index.ts";
import { grantFor } from "./member-mail.ts";

const labelColumns = {
  id: labels.id,
  name: labels.name,
  color: labels.color,
  icon: labels.icon,
  parentId: labels.parentId,
};

type LabelRow = {
  id: string;
  name: string;
  color: string;
  icon: string;
  parentId: string | null;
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
  const [made] = await db
    .insert(labels)
    .values({
      id: uuidv7(),
      orgId: member.orgId,
      memberId,
      name: input.name,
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

/** Renames, recolours or moves one of the member's labels, or changes its icon. */
export async function updateLabel(
  db: Db,
  memberId: string,
  labelId: string,
  patch: {
    name?: string | undefined;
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
  try {
    const [row] = await db
      .update(labels)
      .set({
        ...(patch.name !== undefined ? { name: patch.name } : {}),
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
