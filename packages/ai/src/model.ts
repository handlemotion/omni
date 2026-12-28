import type { Usage } from "./types.ts";

/** What a response spent. Cache writes and reads count as input: they are billed as input. */
export function usageOf(u: {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}) {
  return {
    tokensIn:
      u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    tokensOut: u.output_tokens,
  } satisfies Usage;
}

/** A response's text blocks, joined. Thinking and other blocks are left out. */
export function textOf(content: readonly { type: string }[]) {
  return content
    .filter((block): block is { type: "text"; text: string } => block.type === "text")
    .map((block) => block.text)
    .join("");
}
