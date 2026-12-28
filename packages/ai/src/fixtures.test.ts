import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { recordingUrl, scenarioSteps } from "../eval/scenarios.ts";
import { createGeminiClient } from "./gemini.ts";
import { triageBody } from "./judge.ts";
import { shouldMarkSpam, viewFor } from "./policy.ts";
import { triage } from "./triage.ts";

const steps = await scenarioSteps();
const recorded = createGeminiClient({ apiKey: "recorded" });

describe.each(steps)("$id ($eml)", ({ id, input, view, labels, verificationCode }) => {
  const recording = JSON.parse(readFileSync(recordingUrl(id), "utf8")) as {
    request: unknown;
    response: unknown;
  };

  it("still sends the request the answers were recorded for", () => {
    expect(triageBody(recorded, input)).toEqual(recording.request);
  });

  it(`routes to ${view ?? "inbox"}`, async () => {
    const client = createGeminiClient({
      apiKey: "recorded",
      fetch: async () => Response.json(recording.response),
    });
    const result = await triage(client, input);
    const outcome = shouldMarkSpam(result) ? "spam" : viewFor(result);
    expect(outcome).toBe(view);
    expect(result.labelIds).toEqual(labels);
    expect(result.verificationCode ?? null).toBe(verificationCode ?? null);
  });
});
