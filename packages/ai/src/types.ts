import type Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-haiku-5-5";

/**
 * The AI views triage files mail into. Mail that fits neither (a receipt, a personal FYI, a
 * wordless closer, or spam) has `view: null`; unwanted bulk/campaign mail also sets `spam: true`.
 */
export const AI_VIEWS = ["needs_reply", "waiting_on_them"] as const;
export type AiView = (typeof AI_VIEWS)[number];

/** The Worker passes a real `Anthropic` instance; only `messages` is used (for Drive OCR). */
export type ModelClient = Pick<Anthropic, "messages">;

export interface Usage {
  tokensIn: number;
  tokensOut: number;
}

export const NO_USAGE: Usage = { tokensIn: 0, tokensOut: 0 };

export const addUsage = (a: Usage, b: Usage) =>
  ({ tokensIn: a.tokensIn + b.tokensIn, tokensOut: a.tokensOut + b.tokensOut }) satisfies Usage;

export interface ListSignals {
  listUnsubscribe?: boolean;
  listId?: string | null;
  precedence?: string | null;
  autoSubmitted?: string | null;
  unsubscribed?: boolean;
}

export interface TriageAddress {
  name?: string | null;
  address: string;
}

export interface TriageAttachment {
  filename: string;
  mimeType: string;
}

export interface TriageLabel {
  id: string;
  /** Never sent to the model. */
  memberId: string;
  name: string;
  parent?: string | null;
  /** Optional member-written criteria for what mail belongs under this label. */
  description?: string | null;
}

/** Triage input: never attachment bytes or HTML. */
export interface TriageInput {
  from: TriageAddress;
  to?: readonly TriageAddress[];
  cc?: readonly TriageAddress[];
  /** Whether the reader was addressed directly (`to`) or only copied (`cc`). */
  readerRole?: "to" | "cc";
  /** Own addresses normalized to lowercase, used to replace self in `to`/`cc` with "the reader". */
  selfAddresses?: ReadonlySet<string>;
  subject: string;
  latestText: string;
  latestFromUs: boolean;
  messageCount: number;
  repliedBefore: boolean;
  list?: ListSignals;
  attachments?: readonly TriageAttachment[];
  sentAt?: Date;
  now?: Date;
  earlierMessages?: ReadonlyArray<{ from: string; fromUs: boolean; text: string }>;
  /** Members' own views (custom labels). */
  labels?: readonly TriageLabel[];
  /** Whole days since the latest message, set on a daily re-check. */
  quietDays?: number;
  /** Deterministic candidate verification codes extracted from subject + text. */
  codeCandidates?: readonly string[];
}

export type TriageSource = "rule" | "ai" | "fallback";

export interface TriageResult {
  view: AiView | null;
  /** True for unwanted bulk/campaign/unsubscribed mail that belongs in the Spam (Junk) folder. */
  spam: boolean;
  /** 0..1. Rule results are 1; fallbacks are 0. */
  confidence: number;
  source: TriageSource;
  usage: Usage;
  model?: string;
  /** Ids from the input's `labels` that fit the thread. Only ever added, never taken off. */
  labelIds?: string[];
  /** One-time verification or sign-in code chosen by Decision 2, or null when none fits. */
  verificationCode?: string | null;
}
