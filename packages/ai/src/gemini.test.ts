import { describe, expect, it } from "vitest";
import { createGeminiClient, GeminiError } from "./gemini.ts";
import { pickLabels } from "./judge.ts";
import { triage } from "./triage.ts";
import type { TriageInput } from "./types.ts";

const thread: TriageInput = {
  from: { name: "Ana", address: "ana@client.example" },
  subject: "Contract renewal",
  latestText: "Can you confirm the new terms by Friday?",
  latestFromUs: false,
  messageCount: 1,
  repliedBefore: false,
};

const answering = (reply: () => Response) =>
  createGeminiClient({ apiKey: "test-key", fetch: async () => reply() });

describe("triage on Gemini", () => {
  it("gives an email Google's filters refuse no view instead of retrying it forever", async () => {
    const client = answering(() =>
      Response.json({ error: { code: "safety", message: "blocked" } }, { status: 400 }),
    );
    expect(await triage(client, thread)).toMatchObject({
      view: null,
      spam: false,
      source: "fallback",
    });
  });

  it.each([
    ["a bad request", () => Response.json({ error: { code: "invalid" } }, { status: 400 })],
    ["a rate limit", () => new Response("slow down", { status: 429 })],
    ["a body that isn't JSON", () => new Response("<html>")],
  ] as const)("throws on %s so the job is retried or recorded", async (_, reply) => {
    await expect(triage(answering(reply), thread)).rejects.toBeInstanceOf(GeminiError);
  });

  it("marks mail from an unsubscribed list as spam without asking Gemini", async () => {
    const client = answering(() => new Response("", { status: 500 }));
    const left = { ...thread, list: { listUnsubscribe: true, unsubscribed: true } };
    expect(await triage(client, left)).toMatchObject({ view: null, spam: true, source: "rule" });
  });
});

describe("pickLabels", () => {
  it("keeps each member's three likeliest, so one member's labels never crowd out another's", () => {
    const label = (id: string, memberId: string) => ({ id, memberId, name: id });
    const asked = [
      ...["a1", "a2", "a3", "a4"].map((id) => label(id, "ana")),
      label("b1", "bea"),
      label("b2", "bea"),
    ];
    expect(pickLabels(asked, [0.9, 0.99, 0.95, 0.98, 0.85, 0.7])).toEqual(["a2", "a4", "a3", "b1"]);
  });
});
