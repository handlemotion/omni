import { useCanGoBack, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  IconArrowUp,
  IconChevronDown,
  IconMail,
  IconSpellcheck,
  IconTrash,
} from "@/components/icons/central";
import { PageNav } from "@/components/shell/page-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuDescription, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import {
  reopenCompose,
  takeComposeDraft,
  takeComposeTo,
  useComposePageOpen,
} from "@/hooks/use-compose-pane.ts";
import { useYourMailboxes } from "@/hooks/use-mailbox-identity.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { BodyEditor } from "./body-editor.tsx";
import { useComposeMailboxes } from "./compose-pane.tsx";
import { AttachButton, ComposerFiles } from "./composer-files.tsx";
import { ComposerFrame } from "./composer.tsx";
import { RecipientField } from "./recipient-field.tsx";
import { useNewMessage } from "./use-new-message.ts";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const LABEL = "w-16";
const ROW =
  "flex min-h-(--composer-row) items-center gap-2.5 border-b px-[var(--composer-x,--spacing(3))] py-1";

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
      <div className="mx-auto flex min-h-full w-full max-w-[1200px] flex-col gap-5 px-4 pt-6 pb-4 md:px-8 md:pt-10 md:pb-8">
        <div className="flex items-center">
          <PageNav />
          <h1 className="px-1 text-2xl font-medium text-muted-foreground">New email</h1>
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
    <div
      ref={card}
      className="flex min-h-[28rem] flex-1 flex-col overflow-hidden rounded-2xl border bg-background [--composer-x:--spacing(5)]"
    >
      <ComposerFrame flat fill onFiles={(f) => void files.add(f)}>
        <FromRow mailboxes={props.mailboxes} value={m.mailboxId} onChange={m.changeMailbox} />
        <RecipientField
          label="To:"
          labelWidth={LABEL}
          value={m.to}
          autoFocus
          onChange={m.setTo}
          end={
            !m.showCopies && (
              <Button
                intent="plain"
                size="sm"
                className="-me-2 shrink-0 text-muted-foreground hover:text-foreground"
                onPress={() => m.setShowCopies(true)}
              >
                Cc / Bcc
              </Button>
            )
          }
        />
        {m.showCopies && (
          <>
            <RecipientField label="Cc:" labelWidth={LABEL} value={m.cc} onChange={m.setCc} />
            <RecipientField label="Bcc:" labelWidth={LABEL} value={m.bcc} onChange={m.setBcc} />
          </>
        )}
        <div data-composer-head className={ROW}>
          <span className={`${LABEL} shrink-0 text-sm text-muted-foreground`}>Subject:</span>
          <Input
            plain
            size="sm"
            aria-label="Subject"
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
          fill
        />
        <ComposerFiles files={files.files} onRemove={files.remove} />
        <div className="flex items-center justify-between gap-2 px-(--composer-x) pt-1 pb-4">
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

const PILL =
  "rounded-full [--btn-bg:color-mix(in_oklab,var(--color-primary)_10%,transparent)] [--btn-overlay:color-mix(in_oklab,var(--color-primary)_16%,transparent)] [--btn-foreground:var(--color-primary)] [--btn-icon:var(--color-primary)]";

function FromRow(props: {
  mailboxes: { id: string; address: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const yours = useYourMailboxes();
  const labelOf = (id: string) => yours.find((box) => box.id === id)?.label;
  const address = props.mailboxes.find((m) => m.id === props.value)?.address;
  return (
    <div data-composer-head className={ROW}>
      <span className={`${LABEL} shrink-0 text-sm text-muted-foreground`}>From:</span>
      {props.mailboxes.length > 1 ? (
        <MenuTrigger>
          <Button
            intent="plain"
            size="sm"
            aria-label={`From ${address}`}
            className={`min-w-0 ${PILL}`}
          >
            <span className="truncate">{address}</span>
            <IconChevronDown />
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
        <span
          className={`inline-flex h-7 min-w-0 items-center px-2.5 text-sm ${PILL} bg-primary/10 text-primary`}
        >
          <span className="truncate">{address}</span>
        </span>
      )}
    </div>
  );
}
