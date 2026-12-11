import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { IconArrowUp, IconSpellcheck, IconTrash } from "@/components/icons/central";
import { PageNav } from "@/components/shell/page-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import {
  reopenCompose,
  takeComposeDraft,
  takeComposeTo,
  useComposePageOpen,
} from "@/hooks/use-compose-pane.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { BodyEditor } from "./body-editor.tsx";
import { useComposeMailboxes } from "./compose-pane.tsx";
import { AttachButton, ComposerFiles } from "./composer-files.tsx";
import { ComposerFrame, FromRow, Recipients } from "./composer.tsx";
import { useNewMessage } from "./use-new-message.ts";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

type Initial = {
  mailboxId?: string | undefined;
  to?: string | undefined;
  subject?: string | undefined;
};

/**
 * New mail on its own page in Mail: a muted title over one card of rows (From, To with Cc and
 * Bcc on demand, Subject), the body with the signature under it, and a toolbar (attach, discard,
 * spelling; Send at the end). Send or Discard leave the page; an undone send opens it again with
 * what was sent.
 */
export function ComposePage({ initial }: { initial: Initial }) {
  useComposePageOpen();
  const mailboxes = useComposeMailboxes();
  const [restored] = useState(takeComposeDraft);
  const [to] = useState(takeComposeTo);
  const mailboxId = restored?.mailboxId || initial.mailboxId || mailboxes[0]?.id || "";
  const leave = useLeave();
  return (
    <section aria-label="New email" className="min-w-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6 md:py-12">
        <div className="flex items-center">
          <PageNav />
          <h1 className="px-1 text-xl font-medium text-muted-foreground">New email</h1>
        </div>
        {mailboxId && (
          <ComposeCard
            key={mailboxId}
            mailboxId={mailboxId}
            mailboxes={mailboxes}
            initial={{ to: to?.join(", ") ?? initial.to, subject: initial.subject }}
            restored={restored}
            onLeave={leave}
          />
        )}
      </div>
    </section>
  );
}

function useLeave() {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const workspace = useWorkspaceSlug();
  return () => {
    if (canGoBack) router.history.back();
    else void router.navigate({ href: workspaceHref(workspace, "/mail/inbox") });
  };
}

function ComposeCard(props: {
  mailboxId: string;
  mailboxes: { id: string; address: string }[];
  initial: { to?: string | undefined; subject?: string | undefined };
  restored: Parameters<typeof useNewMessage>[0]["restored"];
  onLeave: () => void;
}) {
  const m = useNewMessage({ ...props, onSent: props.onLeave, onUndone: reopenCompose });
  const { files } = m;
  const card = useRef<HTMLDivElement>(null);
  const [spelling, setSpelling] = useState(true);
  useEffect(() => {
    const body = card.current?.querySelector<HTMLElement>("[data-composer-body]");
    if (body) body.spellcheck = spelling;
  }, [spelling, m.ready]);
  return (
    <div ref={card} className="overflow-hidden rounded-2xl border bg-background">
      <ComposerFrame flat onFiles={(f) => void files.add(f)}>
        <FromRow mailboxes={props.mailboxes} value={m.mailboxId} onChange={m.changeMailbox} />
        <Recipients
          to={m.to}
          cc={m.cc}
          bcc={m.bcc}
          showCopies={m.showCopies}
          onShowCopies={() => m.setShowCopies(true)}
          autoFocus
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
          ref={m.textarea}
          label="Message"
          readOnly={!m.ready}
          value={m.html}
          onChange={m.setBody}
          onImages={(images) => files.add(images, { inline: true })}
          onFiles={(picked) => void files.add(picked)}
          onSend={m.send}
        />
        <ComposerFiles files={files.files} onRemove={files.remove} />
        <div className="flex items-center justify-between gap-2 px-[var(--composer-x,--spacing(3))] pt-1 pb-3">
          <div className="flex items-center gap-0.5 rounded-full border p-0.5">
            <AttachButton onFiles={(f) => void files.add(f)} />
            <IconAction
              label="Discard"
              onPress={() => {
                m.discard();
                props.onLeave();
              }}
            >
              <IconTrash />
            </IconAction>
            <IconAction
              label="Check spelling"
              pressed={spelling}
              onPress={() => setSpelling((on) => !on)}
            >
              <IconSpellcheck />
            </IconAction>
          </div>
          <TooltipTrigger delay={400}>
            <Button
              isCircle
              size="sq-sm"
              aria-label="Send"
              isDisabled={!m.canSend}
              isPending={m.isPending}
              onPress={m.send}
              aria-keyshortcuts={isMac ? "Meta+Enter" : "Control+Enter"}
            >
              <IconArrowUp />
            </Button>
            <Tooltip>{`Send ${isMac ? "⌘↵" : "Ctrl+Enter"}`}</Tooltip>
          </TooltipTrigger>
        </div>
      </ComposerFrame>
    </div>
  );
}

function IconAction(props: {
  label: string;
  pressed?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={props.label}
        aria-pressed={props.pressed}
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}
