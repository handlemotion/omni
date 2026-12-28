import type Anthropic from "@anthropic-ai/sdk";

export const AI_MODEL = "claude-haiku-5-5";

/**
 * The AI views triage files mail into. Mail that fits neither (a receipt, a personal FYI, a
 * wordless closer, or spam) has `view: null`; unwanted bulk/campaign mail also sets `spam: true`.
 */
export const AI_VIEWS = ["needs_reply", "waiting_on_them"] as const;
export type AiView = (typeof AI_VIEWS)[number];

/** The Worker passes a real `Anthropic` instance; only `messages` is used. */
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

export interface TriageLabel {
  id: string;
  /** Never sent to the model. */
  memberId: string;
  name: string;
  parent?: string | null;
}

/** Triage input: never attachments or HTML. */
export interface TriageInput {
  from: { name?: string | null; address: string };
  subject: string;
  latestText: string;
  latestFromUs: boolean;
  messageCount: number;
  repliedBefore: boolean;
  list?: ListSignals;
  earlierMessages?: ReadonlyArray<{ from: string; fromUs: boolean; text: string }>;
  /** Members' own views (custom labels). Judged by Gemini and Jev; Claude ignores them. */
  labels?: readonly TriageLabel[];
  /** Whole days since the latest message, set on a daily re-check. */
  quietDays?: number;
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
}

export interface CallOptions {
  model?: string;
  maxInputTokens?: number;
}
