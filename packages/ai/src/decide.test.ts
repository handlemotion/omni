import { describe, expect, it } from "vitest";
import {
  decide,
  decideSent,
  decideStillOpen,
  SENT_TABLE,
  TRIAGE_TABLE,
  type Judgments,
  type SentJudgments,
} from "./decide.ts";
import { shouldMarkSpam, viewFor } from "./policy.ts";
import { JUDGMENTS, SENT_JUDGMENTS } from "./questions.ts";

const person: Judgments = {
  expects_reply: 0.05,
  automated: 0.05,
  bulk: 0.05,
  campaign: 0.05,
  promises_follow_up: 0.05,
  concerns_reader: 0.9,
  deceptive: 0.05,
};

function outcome(judgments: Judgments) {
  const decision = decide(judgments);
  return {
    view: viewFor({ ...decision, source: "ai" }),
    spam: shouldMarkSpam({ ...decision, source: "ai" }),
  };
}

describe("triage truth table", () => {
  it("gives every settled combination of judgments a row of its own", () => {
    for (let mask = 0; mask < 2 ** JUDGMENTS.length; mask++) {
      const judgments = Object.fromEntries(
        JUDGMENTS.map((j, i) => [j, mask & (1 << i) ? 0.95 : 0.05]),
      ) as Judgments;
      const { row, view, spam } = decide(judgments);
      expect({ judgments, row }).not.toMatchObject({ row: "unsettled" });
      expect(TRIAGE_TABLE[row as number]).toMatchObject({ view, spam });
    }
  });

  it.each([
    [
      "a person asking for something",
      { expects_reply: 0.95 },
      { view: "needs_reply", spam: false },
    ],
    [
      "a person promising to get back",
      { promises_follow_up: 0.95, concerns_reader: 0.9 },
      { view: "waiting_on_them", spam: false },
    ],
    [
      "a company check-in that asks for a reply",
      { campaign: 0.95, expects_reply: 0.9 },
      { view: null, spam: true },
    ],
    ["a person just informing", {}, { view: null, spam: false }],
    [
      "a receipt for the reader",
      { automated: 0.95, concerns_reader: 0.95 },
      { view: null, spam: false },
    ],
    [
      "a promotion",
      { bulk: 0.95, automated: 0.9, concerns_reader: 0.05 },
      { view: null, spam: true },
    ],
    [
      "a promotion that asks for a reply",
      { bulk: 0.95, expects_reply: 0.9, concerns_reader: 0.05 },
      { view: null, spam: true },
    ],
    [
      "a phishing alert pretending to concern the reader",
      { automated: 0.9, concerns_reader: 0.9, deceptive: 0.95 },
      { view: null, spam: true },
    ],
    [
      "a phishing email asking for a reply",
      { expects_reply: 0.9, deceptive: 0.95 },
      { view: null, spam: true },
    ],
  ] as const)("routes %s", (_, overrides, expected) => {
    expect(outcome({ ...person, ...overrides })).toEqual(expected);
  });

  it("keeps an unsettled judgment out of every AI view and spam", () => {
    const decision = decide({ ...person, expects_reply: 0.6 });
    expect(decision.row).toBe("unsettled");
    expect(decision.view).toBe("needs_reply");
    expect(outcome({ ...person, expects_reply: 0.6 })).toEqual({ view: null, spam: false });
    expect(outcome({ ...person, campaign: 0.8 })).toEqual({ view: null, spam: false });
  });

  it("ignores an unsettled judgment the deciding row doesn't depend on", () => {
    expect(outcome({ ...person, bulk: 0.97, concerns_reader: 0.03, expects_reply: 0.5 })).toEqual({
      view: null,
      spam: true,
    });
  });

  it("uses the weakest deciding judgment as confidence", () => {
    const decision = decide({ ...person, expects_reply: 0.99, bulk: 0.2 });
    expect(decision.view).toBe("needs_reply");
    expect(decision.confidence).toBeCloseTo(0.8);
    expect(outcome({ ...person, expects_reply: 0.99, bulk: 0.35 })).toEqual({
      view: null,
      spam: false,
    });
  });
});

describe("a re-check", () => {
  const waiting = decide({ ...person, expects_reply: 0.95 });

  it("clears the AI view only on a settled no", () => {
    expect(decideStillOpen(waiting, 0.05)).toMatchObject({
      view: null,
      spam: false,
      confidence: 0.95,
    });
    expect(decideStillOpen(waiting, 0.5)).toBe(waiting);
    expect(decideStillOpen(waiting, 0.95)).toBe(waiting);
  });
});

describe("reader-sent truth table", () => {
  const sent = (judgments: SentJudgments) => viewFor({ ...decideSent(judgments), source: "ai" });
  const closer: SentJudgments = {
    reader_asks_question: 0.03,
    reader_requests_action: 0.04,
    sent_by_system: 0.02,
  };

  it("gives every settled combination a row, and never returns needs_reply or spam", () => {
    for (let mask = 0; mask < 2 ** SENT_JUDGMENTS.length; mask++) {
      const judgments = Object.fromEntries(
        SENT_JUDGMENTS.map((j, i) => [j, mask & (1 << i) ? 0.95 : 0.05]),
      ) as SentJudgments;
      const { row, view, spam } = decideSent(judgments);
      expect(SENT_TABLE[row as number]).toMatchObject({ view, spam });
      expect(view).not.toBe("needs_reply");
      expect(spam).toBe(false);
    }
  });

  it.each([
    ["a closer that asks nothing", {}, null],
    ["a question", { reader_asks_question: 0.95 }, "waiting_on_them"],
    ["a request with no question mark", { reader_requests_action: 0.93 }, "waiting_on_them"],
    [
      "a question beside an unsure request",
      { reader_asks_question: 0.9, reader_requests_action: 0.5 },
      "waiting_on_them",
    ],
    ["an unsure ask", { reader_asks_question: 0.55 }, null],
    ["a sign-in link an app sent", { reader_requests_action: 0.95, sent_by_system: 0.97 }, null],
    ["an ask that may be app-sent", { reader_requests_action: 0.95, sent_by_system: 0.5 }, null],
  ] as const)("routes %s", (_, overrides, view) => {
    expect(sent({ ...closer, ...overrides })).toBe(view);
  });

  it("scores a closer by its least-sure 'no'", () => {
    expect(
      decideSent({ reader_asks_question: 0.02, reader_requests_action: 0.2, sent_by_system: 0.01 })
        .confidence,
    ).toBeCloseTo(0.8);
  });
});
