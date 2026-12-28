const SCAN_CHARS = 4_000;
const MAX_CANDIDATES = 12;

const URL_RE = /https?:\/\/\S+/gi;
const DIGITS = "\\d{3}[ -]\\d{3}|\\d{4,8}";
const MIXED = "[A-Z0-9]{3,5}-[A-Z0-9]{3,5}|[A-Z0-9]{5,8}";
const TOKEN_RE = new RegExp(
  `(?<![\\p{L}\\d#$€£:./,-])(${DIGITS}|${MIXED})(?![\\p{L}\\d:/,-]|\\.\\d)`,
  "gu",
);

/**
 * Candidate one-time verification or sign-in codes in a message, in order of appearance (digit
 * groups joined: `"731 204"` → `"731204"`). Pure deterministic extraction for Gemini Decision 2 to
 * judge and pick from — never guesses on its own.
 */
export function verificationCodeCandidates(message: { subject: string; text: string }) {
  const source = `${message.subject}\n${message.text.slice(0, SCAN_CHARS)}`.replace(URL_RE, " ");
  const found = new Set<string>();
  for (const match of source.matchAll(TOKEN_RE)) {
    const raw = match[1];
    if (!raw || !/\d/.test(raw)) continue;
    const isNumeric = /^[\d -]+$/.test(raw);
    const normalized = isNumeric ? raw.replace(/[ -]/g, "") : raw;
    if (isNumeric && isYear(normalized)) continue;
    if (!isNumeric && !/[A-Z]/.test(normalized)) continue;
    found.add(normalized);
    if (found.size >= MAX_CANDIDATES) break;
  }
  return [...found] satisfies string[];
}

function isYear(code: string) {
  return /^(?:19|20)\d\d$/.test(code);
}
