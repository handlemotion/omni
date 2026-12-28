import { describeDate, formatLongDate } from "./dates.ts";
import { askGemini, geminiBody, nouls, type GeminiClient } from "./gemini.ts";
import { truncateToTokens } from "./policy.ts";
import {
  BACKFILL_NOTE,
  GEMINI_MODEL,
  LABEL_YES,
  labelQuestion,
  SEARCH_EXCERPT_TOKENS,
  type NoulQuestion,
} from "./questions.ts";
import { NO_USAGE, type Usage } from "./types.ts";

export interface BackfillLabel {
  name: string;
  parent?: string | null;
  description?: string | null;
}

export interface BackfillCandidate {
  /** Stable key, e.g. thread id. Never sent to the model. */
  id: string;
  subject: string;
  from: { name: string | null; address: string };
  to?: readonly string[];
  sentAt: Date;
  attachments?: readonly string[];
  excerpt: string;
}

function questionId(index: number) {
  return `thread_${index}`;
}

function threadFacts(candidate: BackfillCandidate, now: Date) {
  const { name, address } = candidate.from;
  return {
    subject: candidate.subject,
    from: name ? `${name} <${address}>` : address,
    ...(candidate.to?.length ? { to: candidate.to.slice(0, 6) } : {}),
    sent: describeDate(candidate.sentAt, now),
    ...(candidate.attachments?.length ? { attachments: candidate.attachments.slice(0, 10) } : {}),
    excerpt: truncateToTokens(candidate.excerpt, SEARCH_EXCERPT_TOKENS),
  };
}

/** Exact `POST /v1beta/decisions` body to backfill one view over a batch of threads. */
export function labelBackfillRequest(
  label: BackfillLabel,
  candidates: readonly BackfillCandidate[],
  options: { now: Date; model?: string },
) {
  const base = labelQuestion(label.name, label.parent, label.description);
  const path = label.parent ? `${label.parent} / ${label.name}` : label.name;
  const note = label.description?.trim();
  const questions: Record<string, NoulQuestion> = Object.fromEntries(
    candidates.map((candidate, i) => [
      questionId(i),
      {
        type: "noul" as const,
        instructions: `${base.instructions}\n${JSON.stringify(threadFacts(candidate, options.now))}`,
        criteria: base.criteria,
      },
    ]),
  );
  return geminiBody(options.model ?? GEMINI_MODEL, {
    state: {
      backfill_note: BACKFILL_NOTE.replace("{today}", formatLongDate(options.now)),
      view: { name: path, ...(note ? { criteria: note } : {}) },
    },
    questions,
  });
}

/**
 * Evaluates a batch of existing threads against one custom view in a single Decision 2 request.
 * Returns ids scoring at or above `LABEL_YES`, along with token usage.
 */
export async function judgeLabelBackfill(
  client: GeminiClient,
  label: BackfillLabel,
  candidates: readonly BackfillCandidate[],
  options: { now: Date; signal?: AbortSignal },
) {
  if (candidates.length === 0) {
    return {
      matchedIds: [] as string[],
      probabilities: new Map<string, number>(),
      model: client.model,
      usage: NO_USAGE satisfies Usage,
    };
  }
  const body = labelBackfillRequest(label, candidates, { now: options.now, model: client.model });
  const response = await askGemini(client, body, options.signal);
  const judgments = nouls(
    response,
    candidates.map((_, i) => questionId(i)),
  );
  const probabilities = new Map<string, number>();
  const matchedIds: string[] = [];
  candidates.forEach((candidate, i) => {
    const p = judgments[questionId(i)] ?? 0;
    probabilities.set(candidate.id, p);
    if (p >= LABEL_YES) matchedIds.push(candidate.id);
  });
  return {
    matchedIds,
    probabilities,
    model: response.model,
    usage: {
      tokensIn: response.usage.input_tokens,
      tokensOut: response.usage.output_tokens,
    } satisfies Usage,
  };
}
