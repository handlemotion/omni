import {
  type AnyPgColumn,
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { createdAt, id, memberId, orgId, updatedAt } from "../columns.ts";
import { threads } from "./messages.ts";

/**
 * A member's own mail labels, beside the AI labels triage files threads under (Needs reply,
 * Awaiting reply), which live on `threads.triage` and have no row here. One level of nesting:
 * a label with a `parent_id` sits under a top-level one. Names are unique per member and
 * parent, ignoring case.
 */
export const labels = pgTable(
  "labels",
  {
    id: id(),
    orgId: orgId(),
    memberId: memberId(),
    name: text("name").notNull(),
    /** Optional member-written criteria for what mail belongs under this label. */
    description: text("description"),
    /** A colour name from `LABEL_COLORS`, not a hex value. */
    color: text("color").notNull().default("gray"),
    /** An icon name from `LABEL_ICONS`. */
    icon: text("icon").notNull().default("tag"),
    parentId: text("parent_id").references(
      () => {
        const result: AnyPgColumn = labels.id;
        return result;
      },
      { onDelete: "cascade" },
    ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("labels_member_name_unique").on(
      t.memberId,
      sql`coalesce(${t.parentId}, '')`,
      sql`lower(${t.name})`,
    ),
  ],
);

/** A label on a thread, for the member who owns the label. */
export const threadLabels = pgTable(
  "thread_labels",
  {
    orgId: orgId(),
    threadId: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    labelId: text("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    memberId: memberId(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.labelId] }),
    index("thread_labels_label_idx").on(t.labelId, t.threadId),
    index("thread_labels_member_thread_idx").on(t.memberId, t.threadId),
  ],
);

/**
 * A label its owner took off a thread. The AI never puts that label back on that thread; putting
 * it on by hand clears the row.
 */
export const threadLabelDismissals = pgTable(
  "thread_label_dismissals",
  {
    orgId: orgId(),
    threadId: text("thread_id")
      .notNull()
      .references(() => threads.id, { onDelete: "cascade" }),
    labelId: text("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    memberId: memberId(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.threadId, t.labelId] }),
    index("thread_label_dismissals_label_idx").on(t.labelId),
    index("thread_label_dismissals_member_idx").on(t.memberId),
  ],
);
