import type { GeminiClient } from "./gemini.ts";
import { triageWithGemini } from "./judge.ts";
import { triageByRule } from "./policy.ts";
import type { TriageInput, TriageResult } from "./types.ts";

/**
 * Classifies a thread into an AI view (`needs_reply`, `waiting_on_them`), `spam`, or plain inbox
 * (`view: null, spam: false`), applies matching custom labels, and extracts verified OTP codes.
 * Rule-settled cases skip the model; API errors throw so the queue retries.
 */
export const triage: (client: GeminiClient, input: TriageInput) => Promise<TriageResult> = async (
  client,
  input,
) => {
  const byRule = triageByRule(input);
  if (byRule) return byRule;
  return triageWithGemini(client, input);
};
