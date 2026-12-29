/** Spec "Rendering rules": over about 120 words renders as a card. */
export const CARD_MIN_WORDS = 121;

/** The newest messages whose HTML is warmed or inlined before a thread opens. */
export const WARM_NEWEST = 3;

/**
 * Whether a message opens as the sender's HTML rather than its text: it has no text of its own,
 * or it is outside mail whose images carry it.
 */
export function opensFull(message: {
  hasHtml: boolean;
  cleanText: string;
  fromTeam: boolean;
  remoteImageCount: number;
}) {
  if (!message.hasHtml) return false;
  if (!message.cleanText.trim()) return true;
  return !message.fromTeam && (message.remoteImageCount > 0 || /\[image: /.test(message.cleanText));
}

/** `bubble` for a short message, `card` for a long one, judged on the stripped text. */
export const messageDisplay: (cleanText: string) => "bubble" | "card" = (cleanText) => {
  let words = 0;
  for (const _ of cleanText.matchAll(/\S+/g)) {
    if (++words >= CARD_MIN_WORDS) return "card";
  }
  return "bubble";
};

/**
 * For each message, oldest first, the To/Cc people no earlier message in the thread included
 * ("Ana added Luis"). The first message adds nobody: everyone on it started the thread.
 */
export function addedParticipants<A extends { address: string }>(
  messages: readonly { fromAddress: string; to: readonly A[]; cc: readonly A[] }[],
) {
  const seen: string[] = [];
  return messages.map((message, index) => {
    const from = { address: message.fromAddress };
    const added = index === 0 ? [] : addedRecipients({ ...message, from }, seen);
    seen.push(...[from, ...message.to, ...message.cc].map((a) => a.address));
    return added;
  }) satisfies A[][];
}

/**
 * People on To/Cc that no earlier message in the thread included, for the "Ana added Luis"
 * system line. `earlier` is every address already seen in the thread. Works on parsed mail and
 * on stored rows alike; addresses compare case-insensitively.
 */
export function addedRecipients<A extends { address: string }>(
  message: { from: { address: string } | null; to: readonly A[]; cc: readonly A[] },
  earlier: Iterable<string>,
) {
  const seen = new Set([...earlier].map((a) => a.toLowerCase()));
  if (message.from) seen.add(message.from.address.toLowerCase());
  return [...message.to, ...message.cc].filter((a) => {
    const key = a.address.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }) satisfies A[];
}

/** Links longer than this are tracking redirects in practice: they cost tokens and say nothing. */
export const AGENT_LINK_MAX = 100;

/**
 * Message text as an agent reads it: links over `AGENT_LINK_MAX` characters dropped (their label
 * stays), empty `( )` left by the HTML-to-text step removed, and the blank lines that leaves
 * collapsed. Short links (an address, a docs page) are kept.
 */
export function withoutLongLinks(text: string) {
  const keep = (url: string) => url.length <= AGENT_LINK_MAX;
  return text
    .replace(/[ \t]*\(\s*(https?:\/\/[^\s)]*)?\s*\)/g, (match, url?: string) =>
      url && keep(url) ? match : "",
    )
    .replace(/https?:\/\/\S+/g, (url) => (keep(url) ? url : ""))
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
