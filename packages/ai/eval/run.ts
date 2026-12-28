/* oxlint-disable no-console -- a CLI report */
import { createGeminiClient } from "../src/gemini.ts";
import { shouldMarkSpam, viewFor } from "../src/policy.ts";
import { triage } from "../src/triage.ts";
import { threads } from "./threads.ts";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("Set GEMINI_API_KEY to run the eval.");
  process.exit(1);
}

const client = createGeminiClient({ apiKey });
let correct = 0;
let filed = 0;
let tokensIn = 0;

for (const thread of threads) {
  const result = await triage(client, thread.input);
  const outcome = shouldMarkSpam(result) ? "spam" : viewFor(result);
  tokensIn += result.usage.tokensIn;
  if (outcome === thread.expected) correct++;
  if (outcome !== null) filed++;
  console.log(
    [
      `${outcome === thread.expected ? "PASS" : "MISS"} ${thread.name.padEnd(36)}`,
      `${(outcome ?? "inbox").padEnd(15)} ${result.confidence.toFixed(2)}`,
      `(expected ${thread.expected ?? "inbox"})`,
      `source=${result.source}`,
    ].join("  "),
  );
}

console.log(
  `\ngemini-decision-2: ${correct}/${threads.length} correct · ${filed} routed · ${tokensIn} tokens in`,
);
