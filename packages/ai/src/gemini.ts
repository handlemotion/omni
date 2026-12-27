import { z } from "zod";
import { GEMINI_MODEL, type NoulQuestion } from "./questions.ts";

export const GEMINI_API_URL = "https://generativelanguage.googleapis.com";
const TIMEOUT_MS = 20_000;

const BLOCKED_CODES = new Set(["safety", "prohibited_content", "blocklist", "content_blocked"]);

export interface GeminiClient {
  provider: "gemini";
  apiKey: string;
  model: string;
  baseUrl: string;
  fetch: typeof fetch;
}

export function createGeminiClient(options: {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}) {
  return {
    provider: "gemini",
    apiKey: options.apiKey,
    model: options.model ?? GEMINI_MODEL,
    baseUrl: options.baseUrl ?? GEMINI_API_URL,
    fetch: options.fetch ?? ((...args) => fetch(...args)),
  } satisfies GeminiClient;
}

/** A failed Gemini call. Thrown, never turned into an answer, so the queue retries the job. */
export class GeminiError extends Error {
  readonly status: number | null;
  /** Google's filters refused the email itself: a retry gets the same answer. */
  readonly blocked: boolean;
  constructor(message: string, status: number | null = null, blocked = false) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.blocked = blocked;
  }
}

/**
 * The exact body sent to `POST /v1beta/decisions`. The state goes as one JSON string, as the API
 * asks for structured data, so an email's text stays a string value and can't pose as a field.
 */
export function geminiBody(
  model: string,
  request: { state: unknown; questions: Record<string, NoulQuestion> },
) {
  return {
    model,
    input: JSON.stringify(request.state),
    questions: Object.fromEntries(
      Object.entries(request.questions).map(([key, { criteria, ...question }]) => [
        key,
        {
          ...question,
          ...(criteria && {
            criteria: { true_description: criteria.true, false_description: criteria.false },
          }),
        },
      ]),
    ),
  };
}

const DecisionsResponse = z.object({
  answers: z.record(z.string(), z.unknown()),
  usage: z.object({ total_input_tokens: z.number(), total_output_tokens: z.number().default(0) }),
});

const ErrorResponse = z.object({ error: z.object({ code: z.unknown() }) });

/** One `POST /v1beta/decisions`, answered in the shape Jev's `ask` answers in. */
export async function askGemini(client: GeminiClient, body: ReturnType<typeof geminiBody>) {
  let response: Response;
  try {
    response = await client.fetch(`${client.baseUrl}/v1beta/decisions`, {
      method: "POST",
      headers: { "x-goog-api-key": client.apiKey, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new GeminiError(`Gemini request failed: ${String(error)}`);
  }
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const { data } = ErrorResponse.safeParse(json);
    const code = String(data?.error.code ?? "");
    throw new GeminiError(
      `Gemini returned ${response.status}: ${JSON.stringify(json).slice(0, 500)}`,
      response.status,
      response.status === 400 && BLOCKED_CODES.has(code),
    );
  }
  const parsed = DecisionsResponse.safeParse(json);
  if (!parsed.success) throw new GeminiError("Gemini returned an unexpected response body");
  return {
    model: body.model,
    answers: parsed.data.answers,
    usage: {
      input_tokens: parsed.data.usage.total_input_tokens,
      output_tokens: parsed.data.usage.total_output_tokens,
    },
  };
}
