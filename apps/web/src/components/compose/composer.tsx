import type { Message, Thread } from "@omni/client";
import { forwardSubject, replySubject } from "@omni/mail-core/compose";
import { useYourMailboxes } from "@/hooks/use-mailbox-identity.ts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { DropZone } from "react-aria-components/DropZone";
import {
  IconChevronDown,
  IconForward,
  IconMail,
  IconReply,
  IconReplyAll,
  IconTrash,
} from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { appToast } from "@/components/ui/toast";
import { Menu, MenuDescription, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import {
  useCancelSend,
  useComposeReply,
  useComposerFiles,
  useDraft,
  useForward,
  useHandoff,
  useRenderCannedReply,
  useReplyFromMailboxes,
  useSignature,
  type CannedReply,
  type ComposerFile,
  type Draft,
} from "@/hooks/use-compose.ts";
import { CannedPicker } from "./canned-picker.tsx";
import { AttachButton, ComposerFiles } from "./composer-files.tsx";
import { useComposerState, type ReplyKind } from "./composer-state.tsx";
import { RecipientField } from "./recipient-field.tsx";
import { Toolbar } from "./toolbar.tsx";
import { asDraftAddresses, draftFiles, filesFromDraft, savedBody } from "./draft-content.ts";
import { hasWords, sendable, startingContent } from "./compose-body.ts";
import { offerUndoSend } from "./undo-send.ts";
import { copyText } from "@/hooks/use-clipboard.ts";
import { BodyEditor, type BodyContent, type BodyHandle } from "./body-editor.tsx";
import { carriedFiles, pastedFiles, textToHtml, uploadedImages, wireHtml } from "./body-html.ts";

const originalFiles: (message: Message | undefined) => ComposerFile[] = (message) => {
  return (message?.attachments ?? [])
    .filter((a) => !a.inline)
    .map((a) => ({
      id: a.id,
      filename: a.filename ?? "Attachment",
      size: a.size,
      mimeType: a.mimeType ?? "",
      status: "ready" as const,
      progress: 1,
      attachment: { kind: "attachment" as const, attachmentId: a.id },
    }));
};

const replyRecipients: (message: Message | undefined) => string[] = (message) => {
  if (!message) return [];
  return message.fromTeam ? message.to.map((a) => a.address) : [message.fromAddress];
};

function customerRecipients(messages: Message[], inbox: string) {
  const ours = new Set([inbox.toLowerCase()]);
  for (const m of messages) if (m.fromTeam) ours.add(m.fromAddress.toLowerCase());
  const seen = new Map<string, string>();
  const add = (address: string) => {
    const key = address.toLowerCase();
    if (!ours.has(key) && !seen.has(key)) seen.set(key, address);
  };
  for (const m of messages.toReversed()) {
    if (!m.fromTeam) add(m.fromAddress);
    for (const a of [...m.to, ...m.cc]) add(a.address);
  }
  return [...seen.values()] satisfies string[];
}

type Mode = "reply" | "forward";

function recipientsFor(kind: ReplyKind, thread: Thread, source: Message | undefined) {
  return (
    kind === "replyAll"
      ? customerRecipients(thread.messages, thread.mailboxAddress)
      : replyRecipients(source ?? thread.messages.at(-1))
  ) satisfies string[];
}

/**
 * The email being written (a reply, or a forward picked from a message's menu), once Reply or
 * Forward opens it: an island under the message it answers (`inline`), or one
 * docked at the bottom of a single email. Replies go from the inbox's
 * address with your name; they show in the thread at once and can be undone while they wait in
 * the outbox. From one of your own mailboxes instead, a reply hands the conversation off to you.
 */
export function ReplyComposer({ thread, inline }: { thread: Thread; inline?: boolean }) {
  const state = useComposerState();
  const showing = state.email;
  const key = `${thread.id}:${state.forwardId ? `forward:${state.forwardId}` : `reply:${state.replyToId ?? ""}`}:${state.generation}`;
  const box = useRef<HTMLDivElement>(null);
  const forwarding = !!state.forwardId;
  useEffect(() => {
    if (!inline || !showing) return;
    const target = box.current?.querySelector<HTMLElement>(
      forwarding ? "input[data-autofocus]" : "[data-composer-body]",
    );
    box.current?.scrollIntoView({ block: "nearest" });
    target?.focus({ preventScroll: true });
  }, [inline, showing, forwarding, key, state.asked]);
  if (!state.email) return null;
  return (
    <div
      ref={box}
      hidden={!showing}
      className={inline ? "relative scroll-mb-6" : "relative bg-background px-2 pt-3 pb-6 sm:px-4"}
    >
      <div className="overflow-hidden rounded-2xl border bg-background">
        <ModeComposer
          key={key}
          thread={thread}
          mode={state.forwardId ? "forward" : "reply"}
          sourceId={state.forwardId ?? state.replyToId}
        />
      </div>
    </div>
  );
}

function ModeComposer(props: { thread: Thread; mode: Mode; sourceId: string | undefined }) {
  const { thread, mode } = props;
  const state = useComposerState();
  const latest = thread.messages.at(-1);
  const { signature, isLoading: signatureLoading } = useSignature(thread.mailboxId);
  const fromOptions = useReplyFromMailboxes({
    id: thread.mailboxId,
    address: thread.mailboxAddress,
  });
  const [fromId, setFromId] = useState(thread.mailboxId);
  const handingOff = mode === "reply" && fromId !== thread.mailboxId;
  const files = useComposerFiles(handingOff ? fromId : thread.mailboxId);
  const reply = useComposeReply();
  const forward = useForward();
  const handoff = useHandoff();
  const cancelSend = useCancelSend();
  const render = useRenderCannedReply(thread.id);

  const replied = thread.messages.find((m) => m.id === props.sourceId) ?? latest;
  const defaultTo = mode === "reply" ? recipientsFor(state.replyKind, thread, replied) : [];
  const [to, setTo] = useState<string[]>(defaultTo);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [html, setHtml] = useState("");
  const [showCopies, setShowCopies] = useState(false);
  const [sourceId, setSourceId] = useState(props.sourceId ?? latest?.id);
  const source = thread.messages.find((m) => m.id === sourceId) ?? latest;
  const [ready, setReady] = useState(false);
  const textarea = useRef<BodyHandle>(null);
  const current = useRef(text);
  current.current = text;
  const setBody = (next: BodyContent) => {
    setText(next.text);
    setHtml(next.html);
  };

  const draft = useDraft(
    {
      mailboxId: thread.mailboxId,
      kind: mode,
      threadId: thread.id,
      ...(sourceId ? { sourceMessageId: sourceId } : {}),
    },
    {
      onConflict: (theirs) => {
        load(theirs);
        appToast.message("A teammate changed this draft. You're now editing their version.");
      },
      matchSource: mode === "forward" || !!props.sourceId,
    },
  );
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const started = useRef(false);
  const load = (saved: Draft) => {
    setBody(savedBody(saved));
    if (saved.sourceMessageId) setSourceId(saved.sourceMessageId);
    if (saved.to.length) setTo(saved.to.map((a) => a.address));
    setCc(saved.cc.map((a) => a.address));
    setBcc(saved.bcc.map((a) => a.address));
    if (saved.cc.length || saved.bcc.length) setShowCopies(true);
    files.reset(filesFromDraft(saved, thread.messages));
  };
  useEffect(() => {
    if (started.current || draft.isLoading || signatureLoading) return;
    started.current = true;
    setReady(true);
    const handed = state.takeHandBack();
    if (handed) {
      setBody({ text: handed.text, html: handed.html ?? textToHtml(handed.text) });
      setTo(handed.to);
      setCc(handed.cc);
      setBcc(handed.bcc);
      if (handed.cc.length || handed.bcc.length) setShowCopies(true);
      files.reset(handed.files);
      touched.current = true;
      return draft.save({
        bodyText: handed.text,
        bodyHtml: wireHtml(handed.html ?? textToHtml(handed.text), handed.files),
        to: asDraftAddresses(handed.to),
        cc: asDraftAddresses(handed.cc),
        bcc: asDraftAddresses(handed.bcc),
      });
    }
    if (draft.draft) return load(draft.draft);
    setBody(startingContent(signature));
    if (mode === "forward") files.reset(originalFiles(source));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- runs once, when both have loaded
  }, [draft.isLoading, signatureLoading]);

  const touched = useRef(false);
  const edited = (
    next: Partial<{ text: string; html: string; to: string[]; cc: string[]; bcc: string[] }>,
  ) => {
    if (!started.current || handingOff) return;
    touched.current = true;
    const body = next.html ?? html;
    draft.save({
      bodyText: next.text ?? text,
      bodyHtml: wireHtml(body, files.files),
      to: asDraftAddresses(next.to ?? to),
      cc: asDraftAddresses(next.cc ?? cc),
      bcc: asDraftAddresses(next.bcc ?? bcc),
      attachments: draftFiles(carriedFiles(files.files, body)),
    });
  };
  const fileIds = draftFiles(files.files)
    .map((f) => ("uploadId" in f ? f.uploadId : f.attachmentId))
    .join();
  useEffect(() => {
    if (touched.current && !files.busy) edited({});
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- saves on file changes only
  }, [fileIds, files.busy]);

  const canSend =
    !files.busy &&
    to.length > 0 &&
    (mode === "forward" || hasWords(text, signature)) &&
    !forward.isPending &&
    !handoff.isPending;

  const send = () => {
    if (!canSend) return;
    const before = {
      text,
      html: uploadedImages(html, files.files),
      to,
      cc,
      bcc,
      files: files.files,
    };
    const attachments = sendable(files.files, html);
    const wire = wireHtml(html, files.files);
    const recipientsChanged =
      mode === "forward" ||
      to.join() !== replyRecipients(source).join() ||
      cc.length > 0 ||
      bcc.length > 0;
    const restore = () => {
      if (!alive.current && state.handBack({ mode, sourceId, ...before })) return;
      if (!alive.current || hasWords(current.current, signature)) {
        void copyText(before.text, "Message");
        appToast.message("Send stopped", { description: "Its text is on your clipboard." });
        return;
      }
      setBody(before);
      setTo(before.to);
      setCc(before.cc);
      setBcc(before.bcc);
      files.reset(before.files);
      textarea.current?.focus();
      edited({
        text: before.text,
        html: before.html,
        to: before.to,
        cc: before.cc,
        bcc: before.bcc,
      });
    };
    const handedOver = draft.detach();
    const sent = (queued: Parameters<typeof offerUndoSend>[0], pending?: { key: string }) => {
      void handedOver.then(draft.remove);
      offerUndoSend(queued, async () => {
        const stopped = await cancelSend(
          queued.actionId,
          pending ? { threadId: thread.id, key: pending.key } : undefined,
        );
        if (stopped) restore();
        return stopped;
      });
    };
    const failed = (error: Error) => {
      appToast.error(error.message);
      restore();
    };

    touched.current = false;
    setBody(startingContent(signature));
    files.reset();
    state.close();
    if (mode === "forward") {
      setTo([]);
      setCc([]);
      setBcc([]);
    }
    if (handingOff) {
      handoff.mutateDetached(
        {
          threadId: thread.id,
          mailboxId: fromId,
          ...(source ? { messageId: source.id } : {}),
          to,
          cc,
          bcc,
          text,
          html: wire,
          attachments,
        },
        { onSuccess: (queued) => sent(queued), onError: failed },
      );
    } else if (mode === "reply") {
      reply.mutateDetached(
        {
          threadId: thread.id,
          text,
          html: wire,
          ...(source ? { messageId: source.id } : {}),
          ...(recipientsChanged ? { to, cc, bcc } : {}),
          attachments,
        },
        {
          onSuccess: (queued, variables) => sent(queued, variables),
          onError: (error) => appToast.error(error.message),
        },
      );
    } else {
      forward.mutateDetached(
        {
          threadId: thread.id,
          ...(source ? { messageId: source.id } : {}),
          to,
          cc,
          bcc,
          text,
          html: wire,
          includeAttachments: false,
          attachments,
        },
        { onSuccess: (queued) => sent(queued), onError: failed },
      );
    }
  };

  const switchTo = (next: ReplyKind | "forward") => {
    if (next === "forward") return state.forward(source?.id ?? latest?.id ?? "");
    state.openReply(next);
    if (mode === "forward") return;
    const recipients = recipientsFor(next, thread, source);
    setTo(recipients);
    edited({ to: recipients });
  };

  const discard = () => {
    touched.current = false;
    void draft.detach().then(draft.remove);
    for (const file of files.files) files.remove(file.id);
    state.close();
  };

  const insertCanned = async (picked: CannedReply) => {
    try {
      const rendered = await render(picked.id);
      textarea.current?.insertText(rendered.text);
      if (rendered.missing.length) {
        appToast.warning("Some details are missing", {
          description: `Fill in ${rendered.missing.join(", ")} before sending.`,
        });
      }
    } catch (error) {
      appToast.error((error as Error).message);
    }
  };

  return (
    <ComposerFrame flat onFiles={(f) => void files.add(f)}>
      <FromRow
        mailboxes={mode === "reply" ? fromOptions : fromOptions.slice(0, 1)}
        value={handingOff ? fromId : thread.mailboxId}
        onChange={(next) => {
          if (files.files.length) {
            for (const file of files.files) files.remove(file.id);
            appToast.message("Attachments removed", {
              description: "Attach them again to send from this address.",
            });
          }
          if (next !== thread.mailboxId) {
            touched.current = false;
            void draft.discard();
          }
          setFromId(next);
        }}
      />
      <Recipients
        to={to}
        cc={cc}
        bcc={bcc}
        showCopies={showCopies}
        onShowCopies={() => setShowCopies(true)}
        autoFocus={mode === "forward"}
        onChange={(next) => {
          if (next.to) setTo(next.to);
          if (next.cc) setCc(next.cc);
          if (next.bcc) setBcc(next.bcc);
          edited(next);
        }}
      />
      <SubjectRow mode={mode} source={source} />
      <BodyEditor
        ref={textarea}
        label={mode === "reply" ? "Reply" : "Message"}
        readOnly={!ready}
        value={html}
        onChange={(next) => {
          setBody(next);
          edited(next);
        }}
        onImages={(images) => files.add(images, { inline: true })}
        onFiles={(picked) => void files.add(picked)}
        onSend={send}
        autoFocus={mode === "reply"}
      />
      <ComposerFiles files={files.files} onRemove={files.remove} />
      <Toolbar
        start={
          <>
            <KindMenu kind={mode === "forward" ? "forward" : state.replyKind} onChange={switchTo} />
            <AttachButton onFiles={(f) => void files.add(f)} />
            <CannedPicker mailboxId={thread.mailboxId} onPick={(r) => void insertCanned(r)} />
          </>
        }
        end={
          <TooltipTrigger delay={400}>
            <Button
              intent="ghost"
              size="sq-sm"
              aria-label="Discard"
              className="text-muted-foreground hover:text-foreground"
              onPress={discard}
            >
              <IconTrash />
            </Button>
            <Tooltip>Discard</Tooltip>
          </TooltipTrigger>
        }
        canSend={canSend}
        isPending={forward.isPending || handoff.isPending}
        onSend={send}
      />
    </ComposerFrame>
  );
}

const KINDS = {
  reply: { icon: IconReply, label: "Reply" },
  replyAll: { icon: IconReplyAll, label: "Reply all" },
  forward: { icon: IconForward, label: "Forward" },
} as const;
type Kind = keyof typeof KINDS;

function KindMenu({ kind, onChange }: { kind: Kind; onChange: (next: Kind) => void }) {
  const current = KINDS[kind];
  return (
    <MenuTrigger>
      <Button intent="outline" size="sm" className="px-2" aria-label={`${current.label}, change`}>
        <current.icon />
        {current.label}
        <IconChevronDown />
      </Button>
      <Menu
        placement="top start"
        selectionMode="single"
        selectedKeys={[kind]}
        onSelectionChange={(keys) => {
          const next = [...keys][0] as Kind | undefined;
          if (next && next !== kind) onChange(next);
        }}
      >
        {(Object.keys(KINDS) as Kind[]).map((id) => {
          const option = KINDS[id];
          return (
            <MenuItem key={id} id={id} textValue={option.label}>
              <option.icon data-slot="icon" />
              <MenuLabel>{option.label}</MenuLabel>
            </MenuItem>
          );
        })}
      </Menu>
    </MenuTrigger>
  );
}

function composerRows(props: { row?: boolean | undefined; fill?: boolean | undefined }) {
  if (props.row)
    return "[--composer-row:--spacing(15)] [--composer-x:--spacing(4)] [--composer-y:--spacing(5)]";
  return props.fill ? "[--composer-row:--spacing(13)]" : "[--composer-row:--spacing(12)]";
}

function SubjectRow(props: { mode: Mode; source: Message | undefined }) {
  const prefix = props.mode === "forward" ? forwardSubject : replySubject;
  const subject = prefix(props.source?.subject ?? "");
  return (
    <div
      data-composer-head
      className="flex min-h-(--composer-row) items-center gap-2.5 border-b px-[var(--composer-x,--spacing(3))] py-1"
    >
      <span className="shrink-0 text-sm text-muted-foreground">Subject</span>
      <span className="min-w-0 truncate text-sm">{subject}</span>
    </div>
  );
}

/** The sending address, a menu when there is more than one. */
export function FromRow(props: {
  mailboxes: { id: string; address: string }[];
  value: string;
  onChange: (id: string) => void;
  /** At the row's end (the new-mail window's own controls). */
  end?: ReactNode;
}) {
  const yours = useYourMailboxes();
  const labelOf = (id: string) => yours.find((box) => box.id === id)?.label;
  const address = props.mailboxes.find((m) => m.id === props.value)?.address;
  return (
    <div
      data-composer-head
      className="flex min-h-(--composer-row) items-center gap-2.5 border-b px-[var(--composer-x,--spacing(3))] py-1"
    >
      <span className="w-8 shrink-0 text-sm text-muted-foreground">From</span>
      {props.mailboxes.length > 1 ? (
        <MenuTrigger>
          <Button
            intent="ghost"
            size="sm"
            aria-label={`From ${address}`}
            className="-ms-0.5 min-w-0"
          >
            <span className="truncate">{address}</span>
            <IconChevronDown className="text-muted-foreground" />
          </Button>
          <Menu
            placement="bottom start"
            selectionMode="single"
            selectedKeys={[props.value]}
            onSelectionChange={(keys) => {
              const next = [...keys][0];
              if (typeof next === "string") props.onChange(next);
            }}
          >
            {props.mailboxes.map((m) => (
              <MenuItem key={m.id} id={m.id} textValue={m.address}>
                <IconMail data-slot="icon" />
                <MenuLabel>{m.address}</MenuLabel>
                {labelOf(m.id) && <MenuDescription>{labelOf(m.id)}</MenuDescription>}
              </MenuItem>
            ))}
          </Menu>
        </MenuTrigger>
      ) : (
        <span className="min-w-0 truncate ps-2 text-sm">{address}</span>
      )}
      {props.end && <div className="ms-auto flex shrink-0 items-center">{props.end}</div>}
    </div>
  );
}

/** The composer's drop zone: files dropped or pasted anywhere on it attach. */
export function ComposerFrame(props: {
  onFiles: (files: File[]) => void;
  flat?: boolean | undefined;
  row?: boolean | undefined;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <DropZone
      aria-label="Drop files to attach"
      getDropOperation={(types) => (types.has("text/plain") ? "cancel" : "copy")}
      onDrop={async (event) => {
        const dropped = await Promise.all(
          event.items.flatMap((item) => (item.kind === "file" ? [item.getFile()] : [])),
        );
        if (dropped.length) props.onFiles(dropped);
      }}
      className={({ isDropTarget }) =>
        [
          "flex flex-col outline-hidden",
          props.flat ? "" : "rounded-xl border bg-background",
          props.fill ? "min-h-0 flex-1" : "",
          composerRows(props),
          isDropTarget ? (props.flat ? "ring-1 ring-ring ring-inset" : "border-ring") : "",
        ].join(" ")
      }
    >
      <div
        className="contents"
        onMouseDown={focusBody}
        onClick={focusBody}
        onPaste={(event) => {
          if (event.defaultPrevented) return;
          const pasted = pastedFiles(event.clipboardData);
          if (!pasted.length) return;
          event.preventDefault();
          props.onFiles(pasted);
        }}
      >
        {props.children}
      </div>
    </DropZone>
  );
}

const CONTROLS =
  "button, a, input, textarea, select, [role=button], [role=combobox], [role=option], [data-composer-head], [data-composer-body]";

function focusBody(event: React.MouseEvent<HTMLElement>) {
  if (event.button !== 0 || (event.target as HTMLElement).closest(CONTROLS)) return;
  const body = event.currentTarget.querySelector<HTMLElement>("[data-composer-body]");
  if (!body || body.contentEditable !== "true") return;
  event.stopPropagation();
  event.preventDefault();
  body.focus();
  const selection = getSelection();
  selection?.selectAllChildren(body);
  selection?.collapseToEnd();
}

/** To, then Cc and Bcc once asked for. */
export function Recipients(props: {
  to: string[];
  cc: string[];
  bcc: string[];
  showCopies: boolean;
  onShowCopies: () => void;
  autoFocus?: boolean;
  onChange: (next: Partial<{ to: string[]; cc: string[]; bcc: string[] }>) => void;
}) {
  return (
    <div data-composer-head className="flex flex-col">
      <RecipientField
        label="To"
        value={props.to}
        autoFocus={props.autoFocus}
        onChange={(to) => props.onChange({ to })}
        end={
          !props.showCopies && (
            <Button
              intent="plain"
              size="sm"
              className="-me-2 shrink-0 text-muted-foreground"
              onPress={props.onShowCopies}
            >
              CC BCC
            </Button>
          )
        }
      />
      {props.showCopies && (
        <>
          <RecipientField label="Cc" value={props.cc} onChange={(cc) => props.onChange({ cc })} />
          <RecipientField
            label="Bcc"
            value={props.bcc}
            onChange={(bcc) => props.onChange({ bcc })}
          />
        </>
      )}
    </div>
  );
}
