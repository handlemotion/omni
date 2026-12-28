import type { Editor } from "@tiptap/react";
import { cn } from "cn";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  IconImage,
  IconMaximize,
  IconMinimize,
  IconMinus,
  IconSpellcheck,
  IconTextSize,
  IconTrash,
  IconX,
} from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { FileTrigger } from "@/components/ui/file-trigger";
import { Input } from "@/components/ui/input";
import { ISLAND } from "@/components/ui/island";
import { appToast } from "@/components/ui/toast";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useAccounts } from "@/hooks/use-accounts.ts";
import {
  closeCompose,
  resizeCompose,
  useComposeWindow,
  type ComposeSize,
  type ComposeStart,
} from "@/hooks/use-compose-pane.ts";
import { useAllMailboxes } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { BodyEditor } from "./body-editor.tsx";
import { AttachButton, ComposerFiles } from "./composer-files.tsx";
import { ComposerFrame, FromRow, Recipients } from "./composer.tsx";
import { ComposerAction, FormatBar } from "./format-bar.tsx";
import { useNewMessage } from "./use-new-message.ts";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

type Mailbox = { id: string; address: string };

function useComposeMailboxes() {
  const { member } = useMember();
  const all = useAllMailboxes().data ?? [];
  return [
    ...all.filter((m) => m.orgId === member.orgId),
    ...all.filter((m) => m.orgId !== member.orgId),
  ];
}

/**
 * New mail, in a window floating over the bottom right of the app (the whole screen on a phone):
 * the lists behind it stay usable. Mount once in the shell; `openCompose` opens it.
 */
export function ComposePane() {
  const open = useComposeWindow();
  const mailboxes = useComposeMailboxes();
  const { shown } = useAccounts();
  useEffect(() => () => closeCompose(), []);
  if (!open) return null;
  const { start } = open;
  const asked = start.draft?.mailboxId ?? start.restored?.mailboxId ?? start.mailboxId;
  const mailboxId = [asked, shown[0]?.id].find((id) => mailboxes.some((m) => m.id === id));
  const from = mailboxId ?? mailboxes[0]?.id;
  if (!from) return null;
  return (
    <ComposeWindow
      key={open.id}
      id={open.id}
      start={start}
      size={open.size}
      asked={open.asked}
      mailboxId={from}
      mailboxes={mailboxes}
    />
  );
}

const WINDOW = `fixed z-30 flex flex-col outline-hidden md:rounded-island md:border ${ISLAND}`;

const SIZES: Record<ComposeSize, string> = {
  minimized:
    "inset-x-4 bottom-4 rounded-island border md:end-2.5 md:bottom-2.5 md:start-auto md:w-80",
  open: "inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:inset-auto md:end-2.5 md:bottom-2.5 md:h-[min(--spacing(140),calc(100svh-var(--spacing-bar)-(--spacing(8))))] md:w-160 md:max-w-[calc(100vw-(--spacing(8)))] md:py-0",
  expanded:
    "inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:inset-x-0 md:top-15 md:bottom-4 md:mx-auto md:w-[min(--spacing(240),calc(100vw-(--spacing(8))))] md:py-0",
};

function ComposeWindow(props: {
  id: number;
  start: ComposeStart;
  size: ComposeSize;
  asked: number;
  mailboxId: string;
  mailboxes: Mailbox[];
}) {
  const { size, asked } = props;
  const m = useNewMessage({
    mailboxId: props.mailboxId,
    start: props.start,
    onSent: () => closeCompose(props.id),
  });
  const { files, body } = m;
  const root = useRef<HTMLDivElement>(null);
  const [addressed] = useState(m.to.length > 0);
  const [formatting, setFormatting] = useState(true);
  const [spelling, setSpelling] = useState(true);
  const [editor, setEditor] = useState<Editor | null>(null);
  const minimized = size === "minimized";

  useEffect(() => {
    if (editor) editor.view.dom.spellcheck = spelling;
  }, [spelling, editor]);
  useEffect(() => {
    if (asked) body.current?.focus();
  }, [asked, body]);

  const close = useCallback(() => {
    if (files.busy) {
      appToast.message("Still uploading files");
      return false;
    }
    closeCompose(props.id);
    return true;
  }, [files.busy, props.id]);

  return (
    <div
      ref={root}
      role="dialog"
      aria-label="New email"
      tabIndex={-1}
      className={cn(WINDOW, SIZES[size])}
      onKeyDown={(event) => {
        if (event.defaultPrevented || !root.current?.contains(event.target as Node)) return;
        if (event.key === "Escape" && !minimized) {
          event.preventDefault();
          resizeCompose("minimized");
        } else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          m.send();
        }
      }}
    >
      {minimized && (
        <div className="flex h-11 items-center gap-1 pe-2">
          <Button
            intent="plain"
            className="h-full min-w-0 flex-1 justify-start rounded-none ps-4 text-start"
            onPress={() => resizeCompose("open")}
          >
            <span className="truncate">{m.subject || "New email"}</span>
          </Button>
          <WindowControls size={size} onClose={close} />
        </div>
      )}
      <div className={minimized ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
        <ComposerFrame flat fill onFiles={(f) => void files.add(f)}>
          <FromRow
            mailboxes={props.mailboxes}
            value={m.mailboxId}
            onChange={m.changeMailbox}
            end={<WindowControls size={size} onClose={close} />}
          />
          <Recipients
            to={m.to}
            cc={m.cc}
            bcc={m.bcc}
            showCopies={m.showCopies}
            onShowCopies={() => m.setShowCopies(true)}
            autoFocus={!addressed}
            onChange={(next) => {
              if (next.to) m.setTo(next.to);
              if (next.cc) m.setCc(next.cc);
              if (next.bcc) m.setBcc(next.bcc);
            }}
          />
          <div
            data-composer-head
            className="flex min-h-(--composer-row) items-center border-b px-[var(--composer-x,--spacing(3))]"
          >
            <Input
              plain
              size="sm"
              aria-label="Subject"
              placeholder="Subject"
              value={m.subject}
              onChange={(event) => m.setSubject(event.target.value)}
            />
          </div>
          <BodyEditor
            ref={body}
            label="Message"
            readOnly={!m.ready}
            value={m.html}
            onChange={m.setBody}
            onImages={(images) => files.add(images, { inline: true })}
            onFiles={(picked) => void files.add(picked)}
            onSend={m.send}
            onEditor={setEditor}
            autoFocus={addressed}
            fill
          />
          <ComposerFiles files={files.files} onRemove={files.remove} />
          {formatting && editor && <FormatBar editor={editor} />}
          <div className="flex items-center justify-between gap-2 border-t p-2">
            <div className="flex items-center gap-0.5">
              <ComposerAction
                label="Discard"
                onPress={() => {
                  m.discard();
                  closeCompose(props.id);
                }}
              >
                <IconTrash />
              </ComposerAction>
              <ComposerAction
                label="Formatting"
                pressed={formatting}
                onPress={() => setFormatting((on) => !on)}
              >
                <IconTextSize />
              </ComposerAction>
              <AttachButton onFiles={(f) => void files.add(f)} />
              <FileTrigger
                allowsMultiple
                acceptedFileTypes={["image/*"]}
                onSelect={(list) => list && body.current?.insertImages([...list])}
              >
                <ComposerAction label="Insert image">
                  <IconImage />
                </ComposerAction>
              </FileTrigger>
              <ComposerAction
                label="Check spelling"
                pressed={spelling}
                onPress={() => setSpelling((on) => !on)}
              >
                <IconSpellcheck />
              </ComposerAction>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                intent="ghost"
                size="sm"
                isDisabled={m.isEmpty}
                onPress={() => {
                  if (close()) appToast.success("Draft saved");
                }}
              >
                Save draft
              </Button>
              <TooltipTrigger delay={400}>
                <Button
                  size="sm"
                  isDisabled={!m.canSend}
                  isPending={m.isPending}
                  onPress={m.send}
                  aria-keyshortcuts={isMac ? "Meta+Enter" : "Control+Enter"}
                >
                  Send
                </Button>
                <Tooltip>{`Send ${isMac ? "⌘↵" : "Ctrl+Enter"}`}</Tooltip>
              </TooltipTrigger>
            </div>
          </div>
        </ComposerFrame>
      </div>
    </div>
  );
}

function WindowControls({ size, onClose }: { size: ComposeSize; onClose: () => void }) {
  const expanded = size === "expanded";
  return (
    <>
      {size === "minimized" ? (
        <ComposerAction label="Open" onPress={() => resizeCompose("open")}>
          <IconMaximize />
        </ComposerAction>
      ) : (
        <>
          <ComposerAction label="Minimize" onPress={() => resizeCompose("minimized")}>
            <IconMinus />
          </ComposerAction>
          <span className="contents max-md:hidden">
            <ComposerAction
              label={expanded ? "Shrink" : "Expand"}
              onPress={() => resizeCompose(expanded ? "open" : "expanded")}
            >
              {expanded ? <IconMinimize /> : <IconMaximize />}
            </ComposerAction>
          </span>
        </>
      )}
      <ComposerAction label="Close" onPress={onClose}>
        <IconX />
      </ComposerAction>
    </>
  );
}
