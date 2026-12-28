/* oxlint-disable no-console -- a CLI report */
import { writeFileSync } from "node:fs";
import { createGeminiClient } from "../src/gemini.ts";
import { triageBody } from "../src/judge.ts";
import { shouldMarkSpam, viewFor } from "../src/policy.ts";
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
  const outcome = shouldMarkSpam(result) ? "spam" : viewFor(result);
  const codeOk =
    step.verificationCode === undefined || result.verificationCode === step.verificationCode;
  const ok =
    outcome === step.view &&
    JSON.stringify(result.labelIds) === JSON.stringify(step.labels) &&
    codeOk;
  if (!ok) misses++;

  if (result.source === "rule") {
    console.log(`${step.id.padEnd(18)} rule → ${outcome}`);
    continue;
  }
  const request = triageBody(client, step.input);
  writeFileSync(recordingUrl(step.id), JSON.stringify({ request, response }, null, 2) + "\n");
  const answers = (response as { answers: Record<string, { noul?: number; choice?: string }> })
    .answers;
  const summary = Object.entries(answers)
    .map(([k, a]) => (a.choice !== undefined ? `${k}=${a.choice}` : `${k}=${a.noul?.toFixed(3)}`))
    .join(" ");
  console.log(
    `${ok ? "PASS" : "MISS"} ${step.id.padEnd(18)} ${outcome ?? "inbox"} @ ${result.confidence.toFixed(3)} (expected ${step.view ?? "inbox"}${step.verificationCode !== undefined ? ` otp=${step.verificationCode} got=${result.verificationCode}` : ""})\n     ${summary}`,
  );
}
console.log(misses === 0 ? "\nAll steps in their expected view." : `\n${misses} step(s) missed.`);
