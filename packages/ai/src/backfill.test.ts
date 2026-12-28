import { describe, expect, it } from "vitest";
import { judgeLabelBackfill, labelBackfillRequest, type BackfillCandidate } from "./backfill.ts";
import { createGeminiClient } from "./gemini.ts";

const now = new Date("2026-11-03T12:00:00Z");

const candidates: BackfillCandidate[] = [
  {
    id: "t-inv",
    subject: "October statement",
    from: { name: "Stripe Billing", address: "billing@stripe.example" },
    sentAt: new Date("2026-10-30T10:00:00Z"),
    attachments: ["Invoice-2026-10.pdf"],
    excerpt: "Your October payment receipt is attached.",
  },
  {
    id: "t-lunch",
    subject: "Lunch Friday?",
    from: { name: "Noa", address: "noa@friends.example" },
    sentAt: new Date("2026-11-02T14:00:00Z"),
    excerpt: "Want to grab tacos on Friday?",
  },
];

describe("judgeLabelBackfill", () => {
  it("builds a single Decision 2 request with label criteria and returns matches at or above LABEL_YES", async () => {
    const label = { name: "Billing", description: "Invoices, receipts, and Stripe statements" };
    const expected = labelBackfillRequest(label, candidates, { now });
    let seen: unknown = null;
    const client = createGeminiClient({
      apiKey: "test",
      fetch: async (_url, init) => {
        seen = JSON.parse(String(init?.body));
        return Response.json({
          answers: {
            thread_0: { type: "noul", noul: 0.96 },
            thread_1: { type: "noul", noul: 0.04 },
          },
          usage: { total_input_tokens: 410, total_output_tokens: 0 },
        });
      },
    });

    const result = await judgeLabelBackfill(client, label, candidates, { now });
    expect(seen).toEqual(expected);
    expect(result.matchedIds).toEqual(["t-inv"]);
    expect(result.usage).toEqual({ tokensIn: 410, tokensOut: 0 });
  });

  it("skips the network when given no candidates", async () => {
    const client = createGeminiClient({
      apiKey: "test",
      fetch: async () => {
        throw new Error("should not call");
      },
    });
    const result = await judgeLabelBackfill(client, { name: "Billing" }, [], { now });
    expect(result.matchedIds).toEqual([]);
    expect(result.usage).toEqual({ tokensIn: 0, tokensOut: 0 });
  });
});
