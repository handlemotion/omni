import type { TriageInput } from "./types.ts";

/** One stored message, as `messages` holds it. */
export interface ThreadMessage {
  fromName: string | null;
  fromAddress: string;
  subject: string;
  /** `clean_text`: the body with quoted replies and signatures stripped. */
  cleanText: string;
  /** `messages.list_unsubscribe`: the header's URIs, empty without one. */
  listUnsubscribe?: readonly string[];
  /** A machine sent it (`messages.automated`). */
  automated?: boolean;
  /** The mailbox left this sender's list. */
  unsubscribed?: boolean;
}

/**
 * `messages` oldest first; the last one is the message being triaged. `isUs` says whether the
 * reader's side wrote a message.
 */
export function triageInputFor<M extends ThreadMessage>(
  messages: readonly M[],
  isUs: (message: M) => boolean,
) {
  const latest = messages.at(-1);
  if (!latest) throw new Error("triageInputFor needs at least one message");
  const earlier = messages.slice(0, -1);
  return {
    from: { name: latest.fromName, address: latest.fromAddress },
    subject: latest.subject,
    latestText: latest.cleanText,
    latestFromUs: isUs(latest),
    messageCount: messages.length,
    repliedBefore: earlier.some((m) => isUs(m)),
    list: {
      listUnsubscribe: Boolean(latest.listUnsubscribe?.length),
      autoSubmitted: latest.automated ? "auto-generated" : null,
      unsubscribed: Boolean(latest.unsubscribed && latest.listUnsubscribe?.length),
    },
    earlierMessages: earlier.map((m) => ({
      from: m.fromAddress,
      fromUs: isUs(m),
      text: m.cleanText,
    })),
  } satisfies TriageInput;
}
