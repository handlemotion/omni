import { verificationCodeCandidates } from "@omni/mail-core/verification-code";
import type { TriageAddress, TriageAttachment, TriageInput } from "./types.ts";

/** One stored message, as `messages` holds it. */
export interface ThreadMessage {
  fromName: string | null;
  fromAddress: string;
  to?: readonly TriageAddress[];
  cc?: readonly TriageAddress[];
  subject: string;
  /** `clean_text`: the body with quoted replies and signatures stripped. */
  cleanText: string;
  sentAt?: Date;
  attachments?: readonly TriageAttachment[];
  /** `messages.list_unsubscribe`: the header's URIs, empty without one. */
  listUnsubscribe?: readonly string[];
  /** A machine sent it (`messages.automated`). */
  automated?: boolean;
  /** The mailbox left this sender's list. */
  unsubscribed?: boolean;
}

export interface TriageInputOptions {
  /** Own addresses normalized to lowercase; used to detect To vs CC and normalize self. */
  selfAddresses?: ReadonlySet<string>;
  /** Reference "today" date (set on re-checks so Decision 2 knows if a deadline passed). */
  now?: Date;
}

function roleOf(latest: Pick<ThreadMessage, "to" | "cc">, selfAddresses?: ReadonlySet<string>) {
  if (!selfAddresses?.size) return undefined;
  if (latest.to?.some((a) => selfAddresses.has(a.address.toLowerCase()))) return "to" as const;
  if (latest.cc?.some((a) => selfAddresses.has(a.address.toLowerCase()))) return "cc" as const;
  return undefined;
}

function optionalContext(
  latest: ThreadMessage,
  latestFromUs: boolean,
  options: TriageInputOptions,
) {
  const readerRole = latestFromUs ? undefined : roleOf(latest, options.selfAddresses);
  const codeCandidates = latestFromUs
    ? []
    : verificationCodeCandidates({ subject: latest.subject, text: latest.cleanText });
  return {
    ...(latest.to?.length ? { to: latest.to } : {}),
    ...(latest.cc?.length ? { cc: latest.cc } : {}),
    ...(readerRole ? { readerRole } : {}),
    ...(options.selfAddresses?.size ? { selfAddresses: options.selfAddresses } : {}),
    ...(latest.attachments?.length ? { attachments: latest.attachments } : {}),
    ...(latest.sentAt ? { sentAt: latest.sentAt } : {}),
    ...(options.now ? { now: options.now } : {}),
    ...(codeCandidates.length ? { codeCandidates } : {}),
  };
}

/**
 * `messages` oldest first; the last one is the message being triaged. `isUs` says whether the
 * reader's side wrote a message.
 */
export function triageInputFor<M extends ThreadMessage>(
  messages: readonly M[],
  isUs: (message: M) => boolean,
  options: TriageInputOptions = {},
) {
  const latest = messages.at(-1);
  if (!latest) throw new Error("triageInputFor needs at least one message");
  const earlier = messages.slice(0, -1);
  const latestFromUs = isUs(latest);
  const hasList = Boolean(latest.listUnsubscribe?.length);
  return {
    from: { name: latest.fromName, address: latest.fromAddress },
    ...optionalContext(latest, latestFromUs, options),
    subject: latest.subject,
    latestText: latest.cleanText,
    latestFromUs,
    messageCount: messages.length,
    repliedBefore: earlier.some((m) => isUs(m)),
    list: {
      listUnsubscribe: hasList,
      autoSubmitted: latest.automated ? "auto-generated" : null,
      unsubscribed: Boolean(latest.unsubscribed && hasList),
    },
    earlierMessages: earlier.map((m) => ({
      from: m.fromAddress,
      fromUs: isUs(m),
      text: m.cleanText,
    })),
  } satisfies TriageInput;
}
