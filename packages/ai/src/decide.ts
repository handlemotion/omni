import {
  JUDGMENTS,
  NOUL_NO,
  NOUL_YES,
  SENT_JUDGMENTS,
  UNSETTLED_CONFIDENCE_CAP,
  type Judgment,
  type SentJudgment,
} from "./questions.ts";
import type { AiView } from "./types.ts";

export type Reading = "yes" | "no" | "unsettled";

export type Judgments = Record<Judgment, number>;
export type SentJudgments = Record<SentJudgment, number>;

export const read: (noul: number) => Reading = (noul) => {
  if (noul >= NOUL_YES) return "yes";
  if (noul <= NOUL_NO) return "no";
  return "unsettled";
};

export interface Row<J extends string = string> {
  when: Partial<Record<J, "yes" | "no">>;
  view: AiView | null;
  spam: boolean;
}

/**
 * Someone else wrote the latest message. First match wins. Every settled combination matches a
 * row (see decide.test.ts). Receipts and personal FYIs stay in Inbox with `view: null, spam: false`;
 * phishing/scams, unwanted campaigns, and bulk/automated mail that do not concern the reader set
 * `spam: true`.
 */
export const TRIAGE_TABLE: readonly Row<Judgment>[] = [
  { when: { deceptive: "yes" }, view: null, spam: true },
  { when: { campaign: "yes" }, view: null, spam: true },
  {
    when: { expects_reply: "yes", automated: "no", bulk: "no", campaign: "no", deceptive: "no" },
    view: "needs_reply",
    spam: false,
  },
  {
    when: {
      promises_follow_up: "yes",
      expects_reply: "no",
      automated: "no",
      bulk: "no",
      campaign: "no",
      deceptive: "no",
    },
    view: "waiting_on_them",
    spam: false,
  },
  { when: { bulk: "yes", concerns_reader: "no" }, view: null, spam: true },
  { when: { automated: "yes", concerns_reader: "no" }, view: null, spam: true },
  { when: { bulk: "yes", concerns_reader: "yes", deceptive: "no" }, view: null, spam: false },
  { when: { automated: "yes", concerns_reader: "yes", deceptive: "no" }, view: null, spam: false },
  {
    when: {
      expects_reply: "no",
      promises_follow_up: "no",
      automated: "no",
      bulk: "no",
      campaign: "no",
      deceptive: "no",
    },
    view: null,
    spam: false,
  },
];

/** The reader wrote the latest message: never spam, never `needs_reply`. */
export const SENT_TABLE: readonly Row<SentJudgment>[] = [
  { when: { sent_by_system: "yes" }, view: null, spam: false },
  {
    when: { reader_asks_question: "yes", sent_by_system: "no" },
    view: "waiting_on_them",
    spam: false,
  },
  {
    when: { reader_requests_action: "yes", sent_by_system: "no" },
    view: "waiting_on_them",
    spam: false,
  },
  { when: { reader_asks_question: "no", reader_requests_action: "no" }, view: null, spam: false },
];

export interface Decision {
  view: AiView | null;
  spam: boolean;
  confidence: number;
  row: number | "unsettled";
}

type Readings<J extends string> = Record<J, Reading>;

function matches<J extends string>(row: Row<J>, readings: Readings<J>) {
  return Object.entries(row.when).every(([j, want]) => readings[j as J] === want);
}

function weakestLink<J extends string>(row: Row<J>, judgments: Record<J, number>) {
  return Math.min(
    ...Object.entries(row.when).map(([j, want]) => {
      const p = judgments[j as J];
      return want === "yes" ? p : 1 - p;
    }),
  );
}

function decideWith<J extends string>(
  table: readonly Row<J>[],
  keys: readonly J[],
  judgments: Record<J, number>,
) {
  const readings = Object.fromEntries(keys.map((j) => [j, read(judgments[j])])) as Readings<J>;
  const index = table.findIndex((row) => matches(row, readings));
  const row = table[index];
  if (row)
    return {
      view: row.view,
      spam: row.spam,
      confidence: weakestLink(row, judgments),
      row: index,
    } satisfies Decision;

  const rounded = Object.fromEntries(
    keys.map((j) => [j, judgments[j] >= 0.5 ? "yes" : "no"]),
  ) as Readings<J>;
  const guess = table.find((r) => matches(r, rounded));
  if (!guess) throw new Error("triage table has no row for a settled combination");
  return {
    view: guess.view,
    spam: guess.spam,
    confidence: Math.min(weakestLink(guess, judgments), UNSETTLED_CONFIDENCE_CAP),
    row: "unsettled",
  } satisfies Decision;
}

export function decide(judgments: Judgments) {
  return decideWith(TRIAGE_TABLE, JUDGMENTS, judgments) satisfies Decision;
}

/** A settled "no answer needed any more" clears the thread's AI view. */
export function decideStillOpen(decision: Decision, stillOpen: number) {
  if (decision.view === null || read(stillOpen) !== "no") return decision;
  return { ...decision, view: null, confidence: 1 - stillOpen } satisfies Decision;
}

export function decideSent(judgments: SentJudgments) {
  return decideWith(SENT_TABLE, SENT_JUDGMENTS, judgments) satisfies Decision;
}
