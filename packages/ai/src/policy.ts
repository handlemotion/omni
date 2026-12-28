import { NO_USAGE, type AiView, type TriageInput, type TriageResult } from "./types.ts";

export const DEFAULT_AUTO_FILE_THRESHOLD = 0.7;
export const SPAM_AUTO_MOVE_THRESHOLD = 0.9;

/** A thread nobody answered for this many days leaves Needs reply and Awaiting reply. */
export const STALE_AFTER_DAYS = 30;

const CHARS_PER_TOKEN = 3;
const TRUNCATION_MARKER = "\n[truncated]";

/**
 * Cases settled without a model call: mail from an unsubscribed list is spam, and a wordless
 * reply from the reader gets no view. First messages stay with the model because the subject may
 * carry the ask.
 */
export const triageByRule: (input: TriageInput) => TriageResult | null = (input) => {
  if (!input.latestFromUs && input.list?.unsubscribed) {
    return { view: null, spam: true, confidence: 1, source: "rule", usage: NO_USAGE };
  }
  if (input.latestFromUs && input.messageCount > 1 && !/[\p{L}\p{N}]/u.test(input.latestText)) {
    return { view: null, spam: false, confidence: 1, source: "rule", usage: NO_USAGE };
  }
  return null;
};

/** The AI view shown for a triage result, or `null` when it belongs in no AI view. */
export function viewFor(
  result: Pick<TriageResult, "view" | "confidence" | "source">,
  threshold = DEFAULT_AUTO_FILE_THRESHOLD,
) {
  if (result.source === "rule") return result.view satisfies AiView | null;
  if (result.source === "fallback") return null satisfies AiView | null;
  return (result.confidence >= threshold ? result.view : null) satisfies AiView | null;
}

/** Whether a triage result should move the thread to the mailbox's Junk (Spam) folder. */
export function shouldMarkSpam(
  result: Pick<TriageResult, "spam" | "confidence" | "source">,
  threshold = SPAM_AUTO_MOVE_THRESHOLD,
) {
  if (!result.spam) return false;
  if (result.source === "rule") return true;
  return result.source === "ai" && result.confidence >= threshold;
}

export function estimateTokens(text: string) {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

export function truncateToTokens(text: string, maxTokens: number) {
  const maxChars = Math.max(0, Math.floor(maxTokens * CHARS_PER_TOKEN));
  if (text.length <= maxChars) return text;
  let cut = text.slice(0, Math.max(0, maxChars - TRUNCATION_MARKER.length));
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  const space = cut.search(/\s\S*$/);
  if (space > cut.length * 0.8) cut = cut.slice(0, space);
  return cut.trimEnd() + TRUNCATION_MARKER;
}

/** Monthly usage window anchored to the subscription's period start, clamped like Stripe. */
export const usageMonth: (anchor: Date, now: Date) => { start: Date; end: Date } = (
  anchor,
  now,
) => {
  let k =
    (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - anchor.getUTCMonth());
  if (addMonths(anchor, k) > now) k -= 1;
  else if (addMonths(anchor, k + 1) <= now) k += 1;
  return { start: addMonths(anchor, k), end: addMonths(anchor, k + 1) };
};

function addMonths(anchor: Date, months: number) {
  const total = anchor.getUTCFullYear() * 12 + anchor.getUTCMonth() + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(anchor.getUTCDate(), lastDay),
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  ) satisfies Date;
}

export const usagePeriod: (
  billing: { periodStart: Date; periodEnd: Date | null; interval: string | null },
  now: Date,
) => { start: Date; end: Date } = (billing, now) => {
  const { periodStart, periodEnd, interval } = billing;
  if (interval !== "year" && periodEnd && periodStart <= now && now < periodEnd) {
    return { start: periodStart, end: periodEnd };
  }
  return usageMonth(periodStart, now);
};
