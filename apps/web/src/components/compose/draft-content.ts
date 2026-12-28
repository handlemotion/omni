import type { Message } from "@omni/client";
import { uploadContentId } from "@omni/mail-core/compose";
import type { ComposerFile, Draft } from "@/hooks/use-compose.ts";
import type { BodyContent } from "./body-editor.tsx";
import { editorHtml, textToHtml } from "./body-html.ts";

/** A saved draft's body, for the editor. */
export const savedBody = (saved: Draft) =>
  ({
    text: saved.bodyText,
    html: saved.bodyHtml
      ? editorHtml(
          saved.bodyHtml,
          saved.attachments.flatMap((a) => ("uploadId" in a && a.uploadId ? [a.uploadId] : [])),
        )
      : textToHtml(saved.bodyText),
  }) satisfies BodyContent;

export const asDraftAddresses = (list: string[]) =>
  list.map((address) => ({ name: null, address }));
type DraftFile = { uploadId: string } | { attachmentId: string };
/** The files a draft keeps: the ones already stored. */
export const draftFiles = (files: ComposerFile[]) =>
  files.flatMap((f) => {
    const result: DraftFile[] =
      f.attachment?.kind === "upload"
        ? [{ uploadId: f.attachment.uploadId }]
        : f.attachment?.kind === "attachment"
          ? [{ attachmentId: f.attachment.attachmentId }]
          : [];
    return result;
  }) satisfies DraftFile[];

/** Files a saved draft carries, named from the thread where they came from an original. */
export const filesFromDraft: (draft: Draft, messages?: Message[]) => ComposerFile[] = (
  draft,
  messages = [],
) => {
  const originals = messages.flatMap((m) => m.attachments);
  return draft.attachments.map((a) => {
    if ("attachmentId" in a && a.attachmentId) {
      const original = originals.find((o) => o.id === a.attachmentId);
      return {
        id: a.attachmentId,
        filename: original?.filename ?? "Attachment",
        size: original?.size ?? 0,
        mimeType: original?.mimeType ?? "",
        status: "ready" as const,
        progress: 1,
        attachment: { kind: "attachment" as const, attachmentId: a.attachmentId },
      };
    }
    const uploadId = "uploadId" in a ? (a.uploadId ?? "") : "";
    const inline = draft.bodyHtml?.includes(`cid:${uploadContentId(uploadId)}`);
    return {
      id: uploadId,
      ...(inline ? { inline: true } : {}),
      filename: "Attached file",
      size: 0,
      mimeType: "",
      status: "ready" as const,
      progress: 1,
      attachment: { kind: "upload" as const, uploadId },
    };
  });
};
