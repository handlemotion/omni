/* oxlint-disable no-console -- a CLI report */
import Anthropic from "@anthropic-ai/sdk";
import { createGeminiClient } from "../src/gemini.ts";
import { createJevClient } from "../src/jev.ts";
import { laneFor } from "../src/policy.ts";
import { triage, type TriageClient } from "../src/triage.ts";
import { threads } from "./threads.ts";

const providers: Array<{ name: string; client: TriageClient }> = [];
if (process.env.GEMINI_API_KEY) {
  providers.push({
    name: "gemini",
    client: createGeminiClient({ apiKey: process.env.GEMINI_API_KEY }),
  });
}
if (process.env.TYPESAFE_API_KEY) {
  providers.push({
    name: "jev",
    client: createJevClient({ apiKey: process.env.TYPESAFE_API_KEY }),
  });
}
const anthropic =
  process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? new Anthropic() : null;
if (anthropic) providers.push({ name: "claude", client: anthropic });

if (providers.length === 0) {
  console.error("Set GEMINI_API_KEY, TYPESAFE_API_KEY and/or ANTHROPIC_API_KEY to run the eval.");
  process.exit(1);
}

const totals = new Map(providers.map((p) => [p.name, { correct: 0, filed: 0, tokensIn: 0 }]));

for (const thread of threads) {
  console.log(`\n${thread.name}  (expected ${thread.expected ?? "no lane"})`);
  for (const { name, client } of providers) {
    const result = await triage(client, thread.input);
    const lane = laneFor(result);
    const total = totals.get(name) ?? { correct: 0, filed: 0, tokensIn: 0 };
    total.tokensIn += result.usage.tokensIn;
    if (result.bucket === thread.expected) total.correct++;
    if (lane !== "unsure") total.filed++;
    console.log(
      [
        `  ${result.bucket === thread.expected ? "PASS" : "MISS"} ${name.padEnd(6)}`,
        `${(result.bucket ?? "no lane").padEnd(15)} ${result.confidence.toFixed(2)}`,
        `lane=${lane}`.padEnd(22),
        `source=${result.source}`,
        result.model ?? "",
      ].join("  "),
    );
  }
}

console.log("");
for (const [name, t] of totals) {
  console.log(
    `${name}: ${t.correct}/${threads.length} correct · ${t.filed} auto-filed · ${t.tokensIn} tokens in`,
  );
}
