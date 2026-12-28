import { readFileSync } from "node:fs";
import { parseMessage } from "@omni/mail-core";
import { cleanMessage } from "@omni/mail-core/clean";
import { triageInputFor, type ThreadMessage } from "../src/input.ts";
import type { AiView, TriageInput, TriageLabel } from "../src/types.ts";

const root = new URL("../../../fixtures/", import.meta.url);
const DAY_MS = 86_400_000;

export type ExpectedOutcome = AiView | "spam" | null;

type ManifestLabel = string | { name: string; parent?: string; description?: string };

interface Manifest {
  reader: string;
  threads: Array<{
    name: string;
    labels?: ManifestLabel[];
    quietDays?: number;
    messages: Array<{
      eml: string;
      view: ExpectedOutcome;
      labels?: string[];
      verificationCode?: string | null;
    }>;
  }>;
}

export interface Step {
  id: string;
  eml: string;
  view: ExpectedOutcome;
  labels: string[] | undefined;
  verificationCode: string | null | undefined;
  input: TriageInput;
}

export const recordingUrl = (id: string) => new URL(`triage/recordings/${id}.json`, root);

async function stored(eml: string) {
  const { message } = await parseMessage(readFileSync(new URL(`eml/${eml}`, root)));
  return {
    fromName: message.from?.name || null,
    fromAddress: message.from?.address ?? "",
    to: message.to,
    cc: message.cc,
    subject: message.subject,
    cleanText: cleanMessage(message).cleanText,
    ...(message.sentAt ? { sentAt: message.sentAt } : {}),
    attachments: message.attachments
      .filter((a): a is typeof a & { filename: string } => !a.inline && Boolean(a.filename))
      .map((a) => ({ filename: a.filename, mimeType: a.mimeType })),
    listUnsubscribe: message.signals.listUnsubscribe,
    automated: message.automated !== null,
  } satisfies ThreadMessage;
}

function toTriageLabel(entry: ManifestLabel) {
  if (typeof entry === "string") {
    return { id: entry, memberId: "reader", name: entry } satisfies TriageLabel;
  }
  return {
    id: entry.name,
    memberId: "reader",
    name: entry.name,
    ...(entry.parent ? { parent: entry.parent } : {}),
    ...(entry.description ? { description: entry.description } : {}),
  } satisfies TriageLabel;
}

export async function scenarioSteps() {
  const manifest = JSON.parse(
    readFileSync(new URL("triage/threads.json", root), "utf8"),
  ) as Manifest;
  const selfAddresses = new Set([manifest.reader.toLowerCase()]);
  const isUs = (message: ThreadMessage) => selfAddresses.has(message.fromAddress.toLowerCase());
  const steps: Step[] = [];
  for (const thread of manifest.threads) {
    const messages: ThreadMessage[] = [];
    const extras = {
      ...(thread.labels && { labels: thread.labels.map(toTriageLabel) }),
      ...(thread.quietDays !== undefined && { quietDays: thread.quietDays }),
    };
    for (const [i, { eml, view, labels, verificationCode }] of thread.messages.entries()) {
      const msg = await stored(eml);
      messages.push(msg);
      const now =
        thread.quietDays !== undefined && msg.sentAt
          ? new Date(msg.sentAt.getTime() + thread.quietDays * DAY_MS)
          : undefined;
      steps.push({
        id: `${thread.name}-${i + 1}`,
        eml,
        view,
        labels,
        verificationCode,
        input: { ...triageInputFor(messages, isUs, { selfAddresses, now }), ...extras },
      });
    }
  }
  return steps satisfies Step[];
}
