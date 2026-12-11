import type { ComposerFile } from "@/hooks/use-compose.ts";
import type { BodyContent } from "./body-editor.tsx";
import { carriedFiles, textToHtml } from "./body-html.ts";

const SIG_SEPARATOR = "-- \n";

const startingBody = (signature: string | null) =>
  signature ? `\n\n${SIG_SEPARATOR}${signature}` : "";

/** Whether `text` holds words of its own, past the signature. */
export function hasWords(text: string, signature: string | null) {
  const own = signature ? text.replace(`${SIG_SEPARATOR}${signature}`, "") : text;
  return own.trim().length > 0;
}

/** A new message's body: blank, with the signature under it. */
export const startingContent = (signature: string | null) => {
  const text = startingBody(signature);
  return { text, html: textToHtml(text) } satisfies BodyContent;
};

/** The files a send carries: the ready ones the body still holds. */
export const sendable = (files: ComposerFile[], html: string) =>
  carriedFiles(files, html).flatMap((f) =>
    f.status === "ready" && f.attachment ? [f.attachment] : [],
  );
