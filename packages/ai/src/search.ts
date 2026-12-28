import { describeDate, formatLongDate } from "./dates.ts";
import { askGemini, geminiBody, nouls, type GeminiClient } from "./gemini.ts";
import { truncateToTokens } from "./policy.ts";
import {
  FILE_RELEVANCE_CRITERIA,
  FILE_RELEVANCE_INSTRUCTIONS,
  FILE_SEARCH_NOTE,
  GEMINI_MODEL,
  RELEVANCE_CRITERIA,
  RELEVANCE_INSTRUCTIONS,
  SEARCH_EXCERPT_TOKENS,
  SEARCH_NOTE,
  type NoulQuestion,
} from "./questions.ts";

export { describeDate } from "./dates.ts";

/** A thread full-text search found, as a person would see it in the results. */
export interface SearchCandidate {
  /** Stable key for the candidate, e.g. the thread id. Never sent to the model. */
  id: string;
  subject: string;
  from: { name: string | null; address: string };
  /** When the best-matching message was sent. */
  sentAt: Date;
  /** The mailbox it was found in, e.g. billing@acme.example. */
  mailbox: string;
  messageCount: number;
  /** A passage of the best-matching message around the query's words. */
  excerpt: string;
}

function questionId(index: number) {
  return `candidate_${index}`;
}

interface Judging<C> {
  note: string;
  question: string;
  criteria: { true: string; false: string };
  facts: (candidate: C, now: Date) => Record<string, unknown>;
}

function judgeRequest<C>(
  judging: Judging<C>,
  query: string,
  candidates: readonly C[],
  options: { now: Date; model?: string },
) {
  const questions: Record<string, NoulQuestion> = Object.fromEntries(
    candidates.map((candidate, i) => [
      questionId(i),
      {
        type: "noul" as const,
        instructions: `${judging.question}\n${JSON.stringify(judging.facts(candidate, options.now))}`,
        criteria: judging.criteria,
      },
    ]),
  );
  return geminiBody(options.model ?? GEMINI_MODEL, {
    state: {
      search_note: judging.note.replace("{today}", formatLongDate(options.now)),
      query,
    },
    questions,
  });
}

async function judgeCandidates<C extends { id: string }>(
  judging: Judging<C>,
  client: GeminiClient,
  query: string,
  candidates: readonly C[],
  options: { now: Date; signal?: AbortSignal },
) {
  if (candidates.length === 0) {
    return { relevance: new Map<string, number>(), model: client.model, tokensIn: 0 };
  }
  const body = judgeRequest(judging, query, candidates, { now: options.now, model: client.model });
  const response = await askGemini(client, body, options.signal);
  const judgments = nouls(
    response,
    candidates.map((_, i) => questionId(i)),
  );
  const relevance = new Map<string, number>(
    candidates.map((candidate, i) => [candidate.id, judgments[questionId(i)] ?? 0]),
  );
  return { relevance, model: response.model, tokensIn: response.usage.input_tokens };
}

const threadJudging: Judging<SearchCandidate> = {
  note: SEARCH_NOTE,
  question: RELEVANCE_INSTRUCTIONS,
  criteria: RELEVANCE_CRITERIA,
  facts: (candidate, now) => {
    const { name, address } = candidate.from;
    return {
      subject: candidate.subject,
      from: name ? `${name} <${address}>` : address,
      sent: describeDate(candidate.sentAt, now),
      mailbox: candidate.mailbox,
      messages_in_thread: candidate.messageCount,
      excerpt: truncateToTokens(candidate.excerpt, SEARCH_EXCERPT_TOKENS),
    };
  },
};

/** The exact body sent to `POST /v1beta/decisions`. Exported so callers can log or replay it. */
export function searchRequest(
  query: string,
  candidates: readonly SearchCandidate[],
  options: { now: Date; model?: string },
) {
  return judgeRequest(threadJudging, query, candidates, options);
}

/**
 * Gemini Decision 2's probability, per candidate id, that the candidate is what the query looks
 * for. A failed call or a missing answer throws `GeminiError`; the caller decides what to show.
 */
export function judgeRelevance(
  client: GeminiClient,
  query: string,
  candidates: readonly SearchCandidate[],
  options: { now: Date; signal?: AbortSignal },
) {
  return judgeCandidates(threadJudging, client, query, candidates, options);
}

/** A Drive file a search found or a recent one, as the person would see it. */
export interface FileCandidate {
  /** Stable key, e.g. the node id. Never sent to the model. */
  id: string;
  name: string;
  /** Where it is: the workspace and drive, e.g. "Acme · Shared". */
  location: string;
  modifiedAt: Date;
  /** The start of the file's text. */
  excerpt: string;
}

const fileJudging: Judging<FileCandidate> = {
  note: FILE_SEARCH_NOTE,
  question: FILE_RELEVANCE_INSTRUCTIONS,
  criteria: FILE_RELEVANCE_CRITERIA,
  facts: (candidate, now) => ({
    name: candidate.name,
    location: candidate.location,
    modified: describeDate(candidate.modifiedAt, now),
    excerpt: truncateToTokens(candidate.excerpt, SEARCH_EXCERPT_TOKENS),
  }),
};

/** The exact Drive relevance body sent to `POST /v1beta/decisions`. */
export function fileSearchRequest(
  query: string,
  candidates: readonly FileCandidate[],
  options: { now: Date; model?: string },
) {
  return judgeRequest(fileJudging, query, candidates, options);
}

/** Decision 2's probability, per file id, that the file fits the query. Throws `GeminiError`. */
export function judgeFileRelevance(
  client: GeminiClient,
  query: string,
  candidates: readonly FileCandidate[],
  options: { now: Date; signal?: AbortSignal },
) {
  return judgeCandidates(fileJudging, client, query, candidates, options);
}

/**
 * Most relevant first. Candidates judged by Decision 2 come first, by probability, with full-text
 * order breaking ties; unjudged candidates follow in full-text order. Input order is text order.
 */
export function rankByRelevance<T extends { id: string }>(
  candidates: readonly T[],
  relevance: ReadonlyMap<string, number>,
) {
  return candidates
    .map((candidate, order) => ({ candidate, order, p: relevance.get(candidate.id) }))
    .toSorted((a, b) => {
      if (a.p === undefined || b.p === undefined) {
        if (a.p !== b.p) return a.p === undefined ? 1 : -1;
        return a.order - b.order;
      }
      return b.p - a.p || a.order - b.order;
    })
    .map(({ candidate }) => candidate) satisfies T[];
}
