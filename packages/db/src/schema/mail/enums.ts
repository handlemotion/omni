import { FOLDER_ROLES, MAIL_ACTION_KINDS, MAILBOX_KINDS } from "@omni/contracts";
import { pgEnum } from "drizzle-orm/pg-core";

export const mailboxKind = pgEnum("mailbox_kind", MAILBOX_KINDS);

export const mailProvider = pgEnum("mail_provider", [
  "purelymail",
  "gmail",
  "microsoft",
  "icloud",
  "imap",
]);

/** What a mailbox copies to its forwarding address. */
export const forwardScope = pgEnum("forward_scope", ["sent", "conversations", "all"]);

export const mailboxStatus = pgEnum("mailbox_status", ["pending", "active", "error", "disabled"]);

export const folderRole = pgEnum("folder_role", FOLDER_ROLES);

export const mailboxAccessRole = pgEnum("mailbox_access_role", ["owner", "member"]);

/**
 * Historical Postgres enum values kept for expand-then-contract: `fyi` and `noise` are no longer
 * written or exposed in API/UI; new code only writes `needs_reply`, `waiting_on_them`, or `null`.
 */
export const triageBucket = pgEnum("triage_bucket", [
  "needs_reply",
  "waiting_on_them",
  "fyi",
  "noise",
]);

export const triageSource = pgEnum("triage_source", ["ai", "person"]);

export const mailActionKind = pgEnum("mail_action_kind", MAIL_ACTION_KINDS);

/**
 * A shared conversation's status: `open` waits on the team, `pending` on the customer,
 * `snoozed` until `snoozed_until`, `resolved` is filed. Transitions: `@omni/mail-core/conversation-status`.
 */
export const conversationStatus = pgEnum("conversation_status", [
  "open",
  "pending",
  "snoozed",
  "resolved",
]);

export const conversationPriority = pgEnum("conversation_priority", [
  "low",
  "normal",
  "high",
  "urgent",
]);

export const conversationEventKind = pgEnum("conversation_event_kind", [
  "status",
  "assigned",
  "priority",
  "tag_added",
  "tag_removed",
  "note",
  "first_response",
  "sla_at_risk",
  "sla_breached",
  "merged",
  "handoff",
]);

export const draftKind = pgEnum("draft_kind", ["new", "reply", "forward"]);

export const mailActionStatus = pgEnum("mail_action_status", [
  "pending",
  "running",
  "done",
  "failed",
]);
