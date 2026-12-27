/* oxlint-disable no-console -- a CLI report */
import { writeFileSync } from "node:fs";
import { createGeminiClient } from "../src/gemini.ts";
import { triageBody } from "../src/judge.ts";
import { laneFor } from "../src/policy.ts";
import { triage } from "../src/triage.ts";
import { recordingUrl, scenarioSteps } from "./scenarios.ts";

const apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  console.error("Set GEMINI_API_KEY to record.");
  process.exit(1);
}

let misses = 0;
for (const step of await scenarioSteps()) {
  let response: unknown = null;
  const client = createGeminiClient({
    apiKey,
    fetch: async (url, init) => {
      const live = await fetch(url, init);
      response = await live.clone().json();
      return live;
    },
  });
  const result = await triage(client, step.input);
  const lane = laneFor(result);
  const ok = lane === step.lane && JSON.stringify(result.labelIds) === JSON.stringify(step.labels);
  if (!ok) misses++;

  if (result.source === "rule") {
    console.log(`${step.id.padEnd(16)} rule → ${lane}`);
    continue;
  }
  const request = triageBody(client, step.input);
  writeFileSync(recordingUrl(step.id), JSON.stringify({ request, response }, null, 2) + "\n");
  const answers = (response as { answers: Record<string, { noul: number }> }).answers;
  const nouls = Object.entries(answers)
    .map(([k, a]) => `${k}=${a.noul.toFixed(3)}`)
    .join(" ");
  console.log(
    `${ok ? "PASS" : "MISS"} ${step.id.padEnd(16)} ${result.bucket} @ ${result.confidence.toFixed(3)} → lane ${lane} (expected ${step.lane})\n     ${nouls}`,
  );
}
console.log(misses === 0 ? "\nAll steps in their expected lane." : `\n${misses} step(s) missed.`);
