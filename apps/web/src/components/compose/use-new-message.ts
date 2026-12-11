import { useEffect, useRef, useState } from "react";
import { appToast } from "@/components/ui/toast";
import { copyText } from "@/hooks/use-clipboard.ts";
import type { NewMessageDraft } from "@/hooks/use-compose-pane.ts";
import { useCancelSend, useComposerFiles, useSendNew, useSignature } from "@/hooks/use-compose.ts";
import type { BodyContent, BodyHandle } from "./body-editor.tsx";
import { textToHtml, uploadedImages, wireHtml } from "./body-html.ts";
import { sendable, startingContent } from "./compose-body.ts";
import { offerUndoSend } from "./undo-send.ts";

/** What a new message starts from, and what happens once it is sent. */
export interface NewMessageOptions {
  mailboxId: string;
  initial: { to?: string | undefined; subject?: string | undefined };
  restored?: NewMessageDraft | undefined;
  /**
   * Called once a send is queued. Without it the form clears for the next message; with it the
   * caller closes the composer, and an undo gets the content back through `onUndone`.
   */
  onSent?: (() => void) | undefined;
  /** Takes an undone send back; false when it can't, and the text goes to the clipboard. */
  onUndone?: ((draft: NewMessageDraft) => boolean) | undefined;
}

/**
 * A new message's state and its send, for every new-mail composer: the sending address, the
 * recipients, subject, body (starting with the signature) and files; Send queues it with an undo.
 */
export function useNewMessage(props: NewMessageOptions) {
  const restored = props.restored;
  const [mailboxId, setMailboxId] = useState(props.mailboxId);
  const { signature, isLoading: signatureLoading } = useSignature(mailboxId);
  const files = useComposerFiles(mailboxId);
  const resetFiles = files.reset;
  const sendNew = useSendNew();
  const cancelSend = useCancelSend();
  const [to, setTo] = useState<string[]>(
    restored?.to ?? (props.initial.to ? props.initial.to.split(/[,;\s]+/).filter(Boolean) : []),
  );
  const [cc, setCc] = useState<string[]>(restored?.cc ?? []);
  const [bcc, setBcc] = useState<string[]>(restored?.bcc ?? []);
  const [showCopies, setShowCopies] = useState(!!(restored?.cc.length || restored?.bcc.length));
  const [subject, setSubject] = useState(restored?.subject ?? props.initial.subject ?? "");
  const [text, setText] = useState(restored?.text ?? "");
  const [html, setHtml] = useState(restored ? (restored.html ?? textToHtml(restored.text)) : "");
  const setBody = (next: BodyContent) => {
    setText(next.text);
    setHtml(next.html);
  };
  const textarea = useRef<BodyHandle>(null);
  const started = useRef(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (started.current || signatureLoading) return;
    started.current = true;
    setReady(true);
    if (restored) return resetFiles(restored.files);
    setBody(startingContent(signature));
  }, [signature, signatureLoading, restored, resetFiles]);

  const canSend = !files.busy && to.length > 0 && !sendNew.isPending;
  const send = () => {
    if (!canSend) return;
    const before = {
      to,
      cc,
      bcc,
      subject,
      text,
      html: uploadedImages(html, files.files),
      files: files.files,
    };
    const restore = () => {
      setTo(before.to);
      setCc(before.cc);
      setBcc(before.bcc);
      setSubject(before.subject);
      setBody(before);
      files.reset(before.files);
    };
    sendNew.mutate(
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
          const { onSent, onUndone } = props;
          if (onSent) {
            onSent();
            offerUndoSend(queued, async () => {
              const stopped = await cancelSend(queued.actionId);
              if (stopped && !onUndone?.({ mailboxId, ...before })) {
                void copyText(before.text, "Message");
                appToast.message("Send stopped", { description: "Its text is on your clipboard." });
              }
              return stopped;
            });
            return;
          }
          setTo([]);
          setCc([]);
          setBcc([]);
          setSubject("");
          setBody(startingContent(signature));
          files.reset();
          offerUndoSend(queued, async () => {
            const stopped = await cancelSend(queued.actionId);
            if (stopped) restore();
            return stopped;
          });
        },
        onError: (error) => appToast.error(error.message),
      },
    );
  };

  const changeMailbox = (next: string) => {
    if (files.files.length) {
      for (const file of files.files) files.remove(file.id);
      appToast.message("Attachments removed", {
        description: "Attach them again to send from this address.",
      });
    }
    setMailboxId(next);
  };
  const discard = () => {
    setTo([]);
    setCc([]);
    setBcc([]);
    setSubject("");
    setBody(startingContent(signature));
    files.reset();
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
    textarea,
    ready,
    canSend,
    isPending: sendNew.isPending,
    send,
    discard,
  };
}
