import { z } from "zod";
import { JEV_MODEL } from "./questions.ts";

export const TYPESAFE_API_URL = "https://api.typesafe.ai";
const TIMEOUT_MS = 20_000;

export interface JevClient {
  provider: "jev";
  apiKey: string;
  model: string;
  baseUrl: string;
  fetch: typeof fetch;
}

export function createJevClient(options: {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetch?: typeof fetch;
}) {
  return {
    provider: "jev",
    apiKey: options.apiKey,
    model: options.model ?? JEV_MODEL,
    baseUrl: options.baseUrl ?? TYPESAFE_API_URL,
    fetch: options.fetch ?? ((...args) => fetch(...args)),
  } satisfies JevClient;
}

/** A failed Jev call. Thrown, never turned into an answer, so the queue retries the job. */
export class JevError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "JevError";
    this.status = status;
  }
}

export const NoulAnswer = z.object({ type: z.literal("noul"), noul: z.number().min(0).max(1) });
const SystemOneResponse = z.object({
  model: z.string(),
  answers: z.record(z.string(), z.unknown()),
  usage: z.object({ input_tokens: z.number(), output_tokens: z.number() }),
});

/** One `POST /v1/systemone`. `signal` cuts it short sooner than the client's own timeout. */
export async function ask(client: JevClient, body: unknown, signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response: Response;
  try {
    response = await client.fetch(`${client.baseUrl}/v1/systemone`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${client.apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    throw new JevError(`TypeSafe request failed: ${String(error)}`);
  }
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 500);
    throw new JevError(`TypeSafe returned ${response.status}: ${detail}`, response.status);
  }
  const parsed = SystemOneResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new JevError("TypeSafe returned an unexpected response body");
  return parsed.data;
}

/** Each key's Noul probability. A missing or malformed answer throws `JevError`. */
export function nouls(response: { answers: Record<string, unknown> }, keys: readonly string[]) {
  const judgments: Record<string, number> = {};
  for (const key of keys) {
    const answer = NoulAnswer.safeParse(response.answers[key]);
    if (!answer.success) throw new JevError(`TypeSafe gave no Noul answer for ${key}`);
    judgments[key] = answer.data.noul;
  }
  return judgments;
}
