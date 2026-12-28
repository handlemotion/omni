import { z } from "zod";
import { createGeminiClient } from "./gemini.ts";
import { createJevClient } from "./jev.ts";
import { triageWithJudge, type JudgeClient } from "./judge.ts";
import { callStructured } from "./model.ts";
import { triageByRule } from "./policy.ts";
import { TRIAGE_SYSTEM, triagePrompt } from "./prompt.ts";
import {
  AI_MODEL,
  AI_VIEWS,
  type CallOptions,
  type ModelClient,
  type TriageInput,
  type TriageResult,
} from "./types.ts";

export const DEFAULT_TRIAGE_INPUT_TOKENS = 1_500;

const TriageOutput = z.object({
  view: z.enum([...AI_VIEWS, "spam", "none"]),
  confidence: z.number().min(0).max(1),
});

const SentOutput = z.object({
  view: z.enum(["waiting_on_them", "none"]),
  confidence: z.number().min(0).max(1),
});

const fallback = (usage: TriageResult["usage"]) =>
  ({ view: null, spam: false, confidence: 0, source: "fallback", usage }) satisfies TriageResult;

export type TriageClient = JudgeClient | ModelClient;

/**
 * Classifies a thread into an AI view (`needs_reply`, `waiting_on_them`), `spam`, or plain inbox
 * (`view: null, spam: false`). Rule-settled cases skip the model; API errors throw so the queue
 * retries.
 */
export const triage: (
  client: TriageClient,
  input: TriageInput,
  options?: CallOptions,
) => Promise<TriageResult> = async (client, input, options = {}) => {
  const byRule = triageByRule(input);
  if (byRule) return byRule;
  if ("provider" in client) return triageWithJudge(client, input);
  return triageWithClaude(client as ModelClient, input, options);
};

export const chooseTriageClient: (config: {
  provider?: "gemini" | "jev" | "claude";
  geminiApiKey?: string;
  geminiModel?: string;
  geminiApiUrl?: string;
  typesafeApiKey?: string;
  jevModel?: string;
  typesafeApiUrl?: string;
  anthropic: ModelClient;
}) => TriageClient = (config) => {
  const keyed = config.geminiApiKey ? "gemini" : config.typesafeApiKey ? "jev" : "claude";
  const provider = config.provider ?? keyed;
  if (provider === "claude") return config.anthropic;
  if (provider === "gemini") {
    if (!config.geminiApiKey) throw new Error("TRIAGE_PROVIDER=gemini needs GEMINI_API_KEY");
    return createGeminiClient({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      baseUrl: config.geminiApiUrl,
    });
  }
  if (!config.typesafeApiKey) throw new Error("TRIAGE_PROVIDER=jev needs TYPESAFE_API_KEY");
  return createJevClient({
    apiKey: config.typesafeApiKey,
    model: config.jevModel,
    baseUrl: config.typesafeApiUrl,
  });
};

const triageWithClaude: (
  client: ModelClient,
  input: TriageInput,
  options: CallOptions,
) => Promise<TriageResult> = async (client, input, options) => {
  const model = options.model ?? AI_MODEL;
  const user = triagePrompt(input, options.maxInputTokens ?? DEFAULT_TRIAGE_INPUT_TOKENS);
  const result = await callStructured(client, {
    model,
    system: TRIAGE_SYSTEM,
    user,
    schema: input.latestFromUs ? SentOutput : TriageOutput,
    maxTokens: 1_024,
  });

  if (!result.ok) return fallback(result.usage);
  const { view, confidence } = result.data as {
    view: (typeof AI_VIEWS)[number] | "spam" | "none";
    confidence: number;
  };
  return {
    view: view === "none" || view === "spam" ? null : view,
    spam: view === "spam",
    confidence,
    source: "ai",
    usage: result.usage,
  };
};
