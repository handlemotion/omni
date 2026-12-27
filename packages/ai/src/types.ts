import type Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-haiku-5-5";

/**
 * The three lanes triage files mail in. Mail that fits none of them, such as a receipt
 * that asks nothing or a "thanks!" the reader sent, gets no lane: its bucket is `null`.
 */
export const BUCKETS = ["needs_reply", "waiting_on_them", "noise"] as const;
export type Bucket = (typeof BUCKETS)[number];

/** A shared conversation's priority; the same values as `threads.priority`. */
export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** One of the inbox's tags, as triage may suggest it. */
export interface HelpdeskTag {
  id: string;
  name: string;
  /** What the team files under it, in their words. Sharpens the tag's question when set. */
  description?: string | null;
}

/** A teammate triage may assign a conversation to, by the role the workspace described. */
export interface HelpdeskTeammate {
  /** The member id. */
  id: string;
  /** What this person handles, in the team's words. Never empty. */
  role: string;
}

/** The Worker passes a real `Anthropic` instance; only `messages` is used. */
export type ModelClient = Pick<Anthropic, "messages">;

/** Tokens one call spent. Add these to the org's `ai_usage` row for the day. */
export interface Usage {
  tokensIn: number;
  tokensOut: number;
}

export const NO_USAGE: Usage = { tokensIn: 0, tokensOut: 0 };

export const addUsage = (a: Usage, b: Usage) =>
  ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut }) satisfies Usage;

/** Signals from list and automation headers. All optional; absent means not present. */
export interface ListSignals {
  listUnsubscribe?: boolean;
  listId?: string | null;
  precedence?: string | null;
  autoSubmitted?: string | null;
  /** The mailbox left this sender's list. */
  unsubscribed?: boolean;
}

/** A label one of the mailbox's members made, as triage may put it on the thread. */
export interface TriageLabel {
  id: string;
  /** Whose label it is. Never sent to the model. */
  memberId: string;
  name: string;
  /** The label it is nested under. */
  parent?: string | null;
}

/** Triage input: the spec's fields only. Never attachments or HTML. */
export interface TriageInput {
  from: { name?: string | null; address: string };
  subject: string;
  /** `clean_text` of the latest message. Truncated to the token budget before it is sent. */
  latestText: string;
  /** The latest message was sent from one of our mailboxes. */
  latestFromUs: boolean;
  messageCount: number;
  /** We have replied in this thread before. */
  repliedBefore: boolean;
  list?: ListSignals;
  /**
   * `clean_text` of earlier messages, oldest first, for context. Jev reads the newest few;
   * the Claude prompt ignores them.
   */
  earlierMessages?: ReadonlyArray<{ from: string; fromUs: boolean; text: string }>;
  /**
   * Set for a shared inbox: triage then also judges priority and which of `tags` fit.
   * Ignored when the latest message is our own: priority and tags describe what a customer asked.
   */
  helpdesk?: { tags: readonly HelpdeskTag[]; teammates?: readonly HelpdeskTeammate[] };
  /** The members' own labels that may fit. Judged by Gemini and Jev; the Claude prompt ignores them. */
  labels?: readonly TriageLabel[];
  /** Set on a re-check: whole days since the latest message. Asks whether it is still open. */
  quietDays?: number;
}

/** What helpdesk triage adds to the bucket. */
export interface HelpdeskTriage {
  priority: Priority;
  /** Ids from the input's `helpdesk.tags`, most likely first. */
  tagIds: string[];
  /**
   * The teammate (an id from `helpdesk.teammates`) whose role covers what the customer asks for,
   * or null when no role clearly does or the message asks nothing of the team.
   */
  assigneeId: string | null;
}

export type TriageSource = "rule" | "ai" | "fallback";

export interface TriageResult {
  /** `null`: triaged, but the thread belongs in no lane. Stored as `threads.triage = null`. */
  bucket: Bucket | null;
  /** 0..1. Rule results are 1; fallbacks are 0, so they always land in Unsure. */
  confidence: number;
  /**
   * `rule`: decided without the model. `ai`: the model's validated answer. `fallback`: the model
   * refused, ran out of tokens, or returned invalid output. All three store as
   * `threads.triage_source = 'ai'`; only a person's re-sort stores `'person'`.
   */
  source: TriageSource;
  usage: Usage;
  /** The versioned model that answered, when a model was called. Log it beside the result. */
  model?: string;
  /**
   * Present when the input asked for it (`helpdesk`, latest message from a customer) and a model
   * answered. Absent on rule results and fallbacks: nothing to set, so nothing is changed.
   */
  helpdesk?: HelpdeskTriage;
  /** Ids from the input's `labels` that fit the thread. Only ever added, never taken off. */
  labelIds?: string[];
}

export interface CallOptions {
  model?: string;
  /** Token budget for untrusted email text in the prompt. */
  maxInputTokens?: number;
}
