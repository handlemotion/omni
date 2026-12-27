import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { helpdeskRecordingUrl, helpdeskSteps } from "../eval/helpdesk-scenarios.ts";
import { recordingUrl, scenarioSteps } from "../eval/scenarios.ts";
import { createGeminiClient } from "./gemini.ts";
import { triageBody } from "./judge.ts";
import { laneFor } from "./policy.ts";
import { triage } from "./triage.ts";

const steps = await scenarioSteps();
const recorded = createGeminiClient({ apiKey: "recorded" });

describe.each(steps)("$id ($eml)", ({ id, input, lane, labels }) => {
  const recording = JSON.parse(readFileSync(recordingUrl(id), "utf8")) as {
    request: unknown;
    response: unknown;
  };

  it("still sends the request the answers were recorded for", () => {
    expect(triageBody(recorded, input)).toEqual(recording.request);
  });

  it(`lands in ${lane}`, async () => {
    const client = createGeminiClient({
      apiKey: "recorded",
      fetch: async () => Response.json(recording.response),
    });
    const result = await triage(client, input);
    expect(laneFor(result)).toBe(lane);
    expect(result.labelIds).toEqual(labels);
  });
});

const helpdesk = await helpdeskSteps();

describe.each(helpdesk)("$id ($eml)", ({ id, input, expect: expected }) => {
  const recording = JSON.parse(readFileSync(helpdeskRecordingUrl(id), "utf8")) as {
    request: unknown;
    response: unknown;
  };

  it("still sends the request the answers were recorded for", () => {
    expect(triageBody(recorded, input)).toEqual(recording.request);
  });

  it(`files it as ${expected.bucket}, ${expected.priority}, for ${expected.assignee ?? "nobody"}`, async () => {
    const client = createGeminiClient({
      apiKey: "recorded",
      fetch: async () => Response.json(recording.response),
    });
    const result = await triage(client, input);
    expect({
      bucket: result.bucket,
      priority: result.helpdesk?.priority,
      tags: result.helpdesk?.tagIds,
      assignee: result.helpdesk?.assigneeId,
    }).toEqual(expected);
  });
});
