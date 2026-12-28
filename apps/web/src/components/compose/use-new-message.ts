import { useEffect, useRef, useState } from "react";
import { appToast } from "@/components/ui/toast";
import { copyText } from "@/hooks/use-clipboard.ts";
import { editsDraft, reopenCompose, type ComposeStart } from "@/hooks/use-compose-pane.ts";
import {
  useCancelSend,
  useComposerFiles,
  useDraft,
  useSendNew,
  useSignature,
  type Draft,
} from "@/hooks/use-compose.ts";
import type { BodyContent, BodyHandle } from "./body-editor.tsx";
import { carriedFiles, textToHtml, uploadedImages, wireHtml } from "./body-html.ts";
import { hasWords, sendable, startingContent } from "./compose-body.ts";
import { asDraftAddresses, draftFiles, filesFromDraft, savedBody } from "./draft-content.ts";
import { offerUndoSend } from "./undo-send.ts";

const contentOf = (draft: Draft) => ({
  to: draft.to.map((a) => a.address),
  cc: draft.cc.map((a) => a.address),
  bcc: draft.bcc.map((a) => a.address),
  subject: draft.subject,
  ...savedBody(draft),
  files: filesFromDraft(draft),
});

function startOf({ draft, restored, to = [], subject = "" }: ComposeStart) {
  if (draft) return contentOf(draft);
  if (restored) return { ...restored, html: restored.html ?? textToHtml(restored.text) };
  return { to, cc: [], bcc: [], subject, text: "", html: "", files: [] };
}

/**
 * A new message's state, its draft and its send: the sending address, the recipients, subject,
 * body (starting with the signature) and files. Every change is saved to a draft of its own, which
 * goes when the message is sent, discarded or left empty. Send queues it, calls `onSent` and
 * offers an undo, which opens it again.
 */
export function useNewMessage(props: {
  mailboxId: string;
  start: ComposeStart;
  onSent: () => void;
}) {
  const { start } = props;
  const [initial] = useState(() => startOf(start));
  const [mailboxId, setMailboxId] = useState(props.mailboxId);
  const { signature, isLoading: signatureLoading } = useSignature(mailboxId);
  const files = useComposerFiles(mailboxId);
  const resetFiles = files.reset;
  const sendNew = useSendNew();
  const cancelSend = useCancelSend();
  const [to, setTo] = useState<string[]>(initial.to);
  const [cc, setCc] = useState<string[]>(initial.cc);
  const [bcc, setBcc] = useState<string[]>(initial.bcc);
  const [showCopies, setShowCopies] = useState(!!(initial.cc.length || initial.bcc.length));
  const [subject, setSubject] = useState(initial.subject);
  const [text, setText] = useState(initial.text);
  const [html, setHtml] = useState(initial.html);
  const setBody = (next: BodyContent) => {
    setText(next.text);
    setHtml(next.html);
  };
  const body = useRef<BodyHandle>(null);

  const saved = useRef<string>(undefined);
  const draft = useDraft(
    { mailboxId, kind: "new" },
    {
      resume: start.draft,
      onConflict: (theirs) => {
        const next = contentOf(theirs);
        saved.current = undefined;
        setTo(next.to);
        setCc(next.cc);
        setBcc(next.bcc);
        setShowCopies(!!(next.cc.length || next.bcc.length));
        setSubject(next.subject);
        setBody(next);
        resetFiles(next.files);
        appToast.message("This draft changed elsewhere. You're now editing the newer version.");
      },
    },
  );
  const { currentId, detach, remove, save } = draft;
  useEffect(() => editsDraft(currentId), [currentId]);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || signatureLoading) return;
    setReady(true);
    if (start.draft || start.restored) return resetFiles(initial.files);
    setBody(startingContent(signature));
  }, [ready, signature, signatureLoading, start, initial, resetFiles]);

  const content = {
    to: asDraftAddresses(to),
    cc: asDraftAddresses(cc),
    bcc: asDraftAddresses(bcc),
    subject,
    bodyText: text,
    bodyHtml: wireHtml(html, files.files),
    attachments: draftFiles(carriedFiles(files.files, html)),
  };
  const version = JSON.stringify([mailboxId, content]);
  const early = [to, cc, bcc, subject];
  const unsaved =
    !!start.restored ||
    JSON.stringify(early) !==
      JSON.stringify([initial.to, initial.cc, initial.bcc, initial.subject]);
  useEffect(() => {
    if (!ready) return;
    const first = saved.current === undefined;
    if (version === saved.current) return;
    saved.current = version;
    if (!first || unsaved) save(content);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `version` is the content
  }, [ready, version, unsaved, save]);

  const isEmpty =
    !to.length &&
    !cc.length &&
    !bcc.length &&
    !subject.trim() &&
    !files.files.length &&
    !hasWords(text, signature);
  const empty = useRef(isEmpty);
  empty.current = isEmpty;
  useEffect(
    () => () => {
      if (empty.current && currentId()) void detach().then(remove);
    },
    [currentId, detach, remove],
  );

  const canSend = ready && !files.busy && to.length > 0 && !sendNew.isPending;
  const send = () => {
    if (!canSend) return;
    const sent = {
      mailboxId,
      to,
      cc,
      bcc,
      subject,
      text,
      html: uploadedImages(html, files.files),
      files: files.files,
    };
    sendNew.mutateDetached(
      {
        mailboxId,
        to,
        cc,
        bcc,
        subject,
        text,
        html: wireHtml(html, files.files),
        attachments: sendable(files.files, html),
      },
      {
        onSuccess: (queued) => {
          void detach().then(remove);
          props.onSent();
          offerUndoSend(queued, async () => {
            const stopped = await cancelSend(queued.actionId);
            if (stopped && !reopenCompose(sent)) {
              void copyText(sent.text, "Message");
              appToast.message("Send stopped", { description: "Its text is on your clipboard." });
            }
            return stopped;
          });
        },
        onError: (error) => appToast.error(error.message),
      },
    );
  };

  const changeMailbox = (next: string) => {
    if (next === mailboxId) return;
    if (files.files.length) {
      for (const file of files.files) files.remove(file.id);
      appToast.message("Attachments removed", {
        description: "Attach them again to send from this address.",
      });
    }
    void detach().then(remove);
    setMailboxId(next);
  };
  const discard = () => {
    void detach().then(remove);
    for (const file of files.files) files.remove(file.id);
  };

  return {
    mailboxId,
    changeMailbox,
    files,
    to,
    cc,
    bcc,
    setTo,
    setCc,
    setBcc,
    showCopies,
    setShowCopies,
    subject,
    setSubject,
    html,
    setBody,
    body,
    ready,
    isEmpty,
    canSend,
    isPending: sendNew.isPending,
    send,
    discard,
  };
}
