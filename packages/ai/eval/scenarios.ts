import { readFileSync } from "node:fs";
import { parseMessage } from "@omni/mail-core";
import { cleanMessage } from "@omni/mail-core/clean";
import { triageInputFor, type ThreadMessage } from "../src/input.ts";
import type { AiView, TriageInput } from "../src/types.ts";

const root = new URL("../../../fixtures/", import.meta.url);

export type ExpectedOutcome = AiView | "spam" | null;

interface Manifest {
  reader: string;
  threads: Array<{
    name: string;
    labels?: string[];
    quietDays?: number;
    messages: Array<{ eml: string; view: ExpectedOutcome; labels?: string[] }>;
  }>;
}

export interface Step {
  id: string;
  eml: string;
  view: ExpectedOutcome;
  labels: string[] | undefined;
  input: TriageInput;
}

export const recordingUrl = (id: string) => new URL(`triage/recordings/${id}.json`, root);

async function stored(eml: string) {
  const { message } = await parseMessage(readFileSync(new URL(`eml/${eml}`, root)));
  return {
    fromName: message.from?.name || null,
    fromAddress: message.from?.address ?? "",
    subject: message.subject,
    cleanText: cleanMessage(message).cleanText,
    listUnsubscribe: message.signals.listUnsubscribe,
    automated: message.automated !== null,
  } satisfies ThreadMessage;
}

export async function scenarioSteps() {
  const manifest = JSON.parse(
    readFileSync(new URL("triage/threads.json", root), "utf8"),
  ) as Manifest;
  const isUs = (message: ThreadMessage) => message.fromAddress.toLowerCase() === manifest.reader;
  const steps: Step[] = [];
  for (const thread of manifest.threads) {
    const messages: ThreadMessage[] = [];
    const extras = {
      ...(thread.labels && {
        labels: thread.labels.map((name) => ({ id: name, memberId: "reader", name })),
      }),
      ...(thread.quietDays !== undefined && { quietDays: thread.quietDays }),
    };
    for (const [i, { eml, view, labels }] of thread.messages.entries()) {
      messages.push(await stored(eml));
      steps.push({
        id: `${thread.name}-${i + 1}`,
        eml,
        view,
        labels,
        input: { ...triageInputFor(messages, isUs), ...extras },
      });
    }
  }
  return steps satisfies Step[];
}
