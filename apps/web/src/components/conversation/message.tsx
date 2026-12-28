import { opensFull, type Message } from "@omni/client";
import { carriesInvite, InviteCard } from "./invite-card.tsx";
import { type ReactNode, useState } from "react";
import { linkSegments } from "@omni/mail-core/links";
import { SenderAvatar, byAddress } from "@/components/avatar/sender-avatar";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionTerm,
} from "@/components/ui/description-list";
import {
  IconChevronDown,
  IconForward,
  IconMail,
  IconNote,
  IconReply,
} from "@/components/icons/central";
import { Link } from "@/components/ui/link";
import { MenuItem, MenuLabel } from "@/components/ui/menu";
import { Tag, TagGroup, TagList } from "@/components/ui/tag-group";
import { appToast } from "@/components/ui/toast";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import type { PendingSend } from "@/lib/pending.ts";
import { AttachmentChips } from "./attachments.tsx";
import { useComposerState } from "../compose/composer-state.tsx";
import { FullMessage } from "./full-message.tsx";
import { MessageMenu, useMessageContextMenu } from "./message-menu.tsx";
import { Unsubscribe } from "./unsubscribe.tsx";
import { useYourMailbox } from "@/hooks/use-mailbox-identity.ts";
import { TIME } from "@/lib/dates.ts";
import { copyText } from "@/hooks/use-clipboard.ts";

const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
const FULL_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Today's messages show the time; older ones the day as well. */
export function messageTime(iso: string) {
  const date = new Date(iso);
  const today = new Date().toDateString() === date.toDateString();
  return (today ? TIME : DAY_TIME).format(date);
}

const personName = (p: { name?: string | null; address: string }) => p.name || p.address;

function list(names: string[]) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "Ana added Luis and Bea." (spec "Rendering rules"). */
export function AddedLine({ message }: { message: Message }) {
  if (!message.addedParticipants.length) return null;
  const who = message.fromMe
    ? "You"
    : personName({ name: message.fromName, address: message.fromAddress });
  return (
    <p className="py-1 text-center text-xs text-subtle-foreground">
      {who} added {list(message.addedParticipants.map(personName))}.
    </p>
  );
}

/**
 * One message in the conversation, as its own island: a bordered card whose header names the
 * sender, their address and who it went to, with Reply, Forward and the time at the end, then what
 * they newly wrote. It can open the full message: the sender's
 * HTML in a sandboxed frame, for when reply stripping got it wrong. A message with no text of its
 * own (an HTML-only mail the stripper emptied) opens that way.
 */
export function MessageItem(props: {
  threadId: string;
  message: Message;
  /** The inbox's own address: it reads as "You" among the recipients. */
  self: string;
  /** Fallback subject for messages without their own subject line. */
  subject?: string | undefined;
  /** The first message in the thread marks the conversation's heading. */
  isFirst?: boolean | undefined;
  /** Indented elevated card in multi-message threads; full-width flat in single emails. */
  card?: boolean | undefined;
  /** Thread-level actions unified into the header for single-message emails. */
  threadActions?: ReactNode;
  /** Thread-level labels unified into the header for single-message emails. */
  threadLabels?: ReactNode;
  /** The message this one answers (its In-Reply-To), when it is in the thread. */
  repliedTo?: Message | undefined;
  /** Brings a message into view, unfolding the timeline first when it is folded away. */
  onShow?: ((messageId: string) => void) | undefined;
}) {
  const { threadId, message } = props;
  const [full, setFull] = useState(opensFull(message));
  const sender = personName({ name: message.fromName, address: message.fromAddress });

  const toggle = message.hasHtml && (
    <HtmlMenuItems full={full} onToggle={() => setFull((open) => !open)} />
  );

  const menu = (
    <MessageMenu label="Message actions" messageId={message.id} extra={toggle} inline visible />
  );
  const htmlLabel = full ? "Show text" : "Show full message";
  const contextMenu = useMessageContextMenu({
    label: "Message actions",
    messageId: message.id,
    extra: [
      message.hasHtml && {
        icon: full ? IconNote : IconMail,
        label: htmlLabel,
        onAction: () => setFull((open) => !open),
      },
    ],
  });
  const unsubscribe = <Unsubscribe threadId={threadId} message={message} />;
  const attachments = <AttachmentChips threadId={threadId} attachments={message.attachments} />;
  const label = `${message.fromMe ? "You" : sender}, ${messageTime(message.sentAt)}`;
  const invite = carriesInvite(message.attachments) && (
    <InviteCard threadId={threadId} messageId={message.id} />
  );

  return (
    <article
      id={messageAnchor(message.id)}
      aria-label={label}
      className={props.card ? THREAD_CARD : SINGLE_EMAIL}
      {...contextMenu}
    >
      <EmailHeader
        message={message}
        sender={sender}
        self={props.self}
        subject={message.subject || props.subject || "(no subject)"}
        isFirst={props.isFirst}
        menu={menu}
        unsubscribe={unsubscribe}
        threadActions={props.threadActions}
        threadLabels={props.threadLabels}
      />
      {invite && <div className={ISLAND_BODY}>{invite}</div>}
      {full ? (
        <FullMessage threadId={threadId} messageId={message.id} />
      ) : (
        <div className={ISLAND_BODY}>
          <Body text={message.cleanText} />
        </div>
      )}
      {message.attachments.length > 0 && <div className={ISLAND_BODY}>{attachments}</div>}
      {message.fromTeam && props.repliedTo && (
        <div className={ISLAND_BODY}>
          <RepliedTo message={props.repliedTo} onShow={props.onShow} />
        </div>
      )}
    </article>
  );
}

const SINGLE_EMAIL = "flex flex-col overflow-hidden bg-background";
const THREAD_CARD = "flex flex-col overflow-hidden rounded-[14px] bg-thread-card";
const ISLAND_BODY = "px-5 pt-4 pb-5";

function HtmlMenuItems(props: { full: boolean; onToggle: () => void }) {
  const label = props.full ? "Show text" : "Show full message";
  return (
    <MenuItem textValue={label} onAction={props.onToggle}>
      {props.full ? <IconNote data-slot="icon" /> : <IconMail data-slot="icon" />}
      <MenuLabel>{label}</MenuLabel>
    </MenuItem>
  );
}

export const messageAnchor = (id: string) => `message-${id}`;

/** Scrolls a mounted message to the middle of the reader; false when it isn't mounted. */
export function scrollToMessage(id: string) {
  const el = document.getElementById(messageAnchor(id));
  el?.scrollIntoView({ behavior: "smooth", block: "center" });
  return !!el;
}

function RepliedTo(props: {
  message: Message | undefined;
  onShow: ((messageId: string) => void) | undefined;
}) {
  const { message } = props;
  if (!message) return null;
  const sender = personName({ name: message.fromName, address: message.fromAddress });
  return (
    <Button
      intent="plain"
      size="text"
      onPress={() => (props.onShow ? props.onShow(message.id) : scrollToMessage(message.id))}
      className="gap-x-1.5 text-xs/4 [--btn-foreground:var(--color-subtle-foreground)] [--btn-icon-active:var(--color-foreground)] [--btn-icon:var(--color-subtle-foreground)] hover:[--btn-foreground:var(--color-foreground)]"
    >
      <IconReply />
      <span>
        Replied to {sender} · <span className="tabular-nums">{messageTime(message.sentAt)}</span>
      </span>
    </Button>
  );
}

function useRecipientName(self: string) {
  const you = useYourMailbox({ address: self })?.label ?? "You";
  return (a: { name?: string | null; address: string }) =>
    a.address.toLowerCase() === self.toLowerCase() ? you : personName(a);
}

function ReplyActions({ message }: { message: Message }) {
  const composer = useComposerState();
  return (
    <>
      <HeaderAction
        label="Reply"
        onPress={() => composer.openReply(composer.shared ? "replyAll" : "reply", message.id)}
      >
        <IconReply />
      </HeaderAction>
      <HeaderAction label="Forward" onPress={() => composer.forward(message.id)}>
        <IconForward />
      </HeaderAction>
    </>
  );
}

function EmailHeader(props: {
  message: Message;
  sender: string;
  self: string;
  subject: string;
  isFirst?: boolean | undefined;
  menu: ReactNode;
  unsubscribe: ReactNode;
  threadActions?: ReactNode;
  threadLabels?: ReactNode;
}) {
  const { message, sender, subject, isFirst, threadActions, threadLabels } = props;
  const [open, setOpen] = useState(false);
  const name = useRecipientName(props.self);
  const recipients = [...message.to, ...message.cc].map(name);
  return (
    <header
      className={`flex flex-col gap-3 px-5 pt-4 ${threadActions ? "pb-2" : "border-b pb-3.5"}`}
    >
      <div className="flex w-full items-start gap-3.5">
        <SenderAvatar
          isSquare
          size="lg"
          who={byAddress(message.fromAddress)}
          name={sender}
          className="mt-0.5 bg-accent text-foreground outline-0 [--avatar-size:40px]"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex items-center justify-between gap-2 leading-[18px]">
            <div className="flex min-w-0 items-baseline gap-1.5 text-sm leading-[18px]">
              <span className="truncate font-semibold">{sender}</span>
              {message.fromName && (
                <span className="min-w-0 shrink-[99] truncate text-muted-foreground max-sm:hidden">
                  {message.fromAddress}
                </span>
              )}
              {props.unsubscribe}
            </div>
            <div className="-my-1 flex h-6 shrink-0 items-center gap-0.5">
              <ReplyActions message={message} />
              {props.menu}
              {threadActions ? (
                <>
                  <span aria-hidden className="mx-1 h-3.5 w-px bg-border" />
                  {threadActions}
                </>
              ) : (
                <time
                  dateTime={message.sentAt}
                  className="ms-2 text-xs text-subtle-foreground tabular-nums"
                >
                  {messageTime(message.sentAt)}
                </time>
              )}
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-3 leading-[18px]">
            {isFirst ? (
              <Heading
                level={2}
                className="line-clamp-2 min-w-0 text-sm leading-[18px] font-normal text-foreground"
                title={subject}
              >
                {subject}
              </Heading>
            ) : (
              <p
                className="line-clamp-2 min-w-0 text-sm leading-[18px] text-foreground"
                title={subject}
              >
                {subject}
              </p>
            )}
            {threadActions && (
              <time
                dateTime={message.sentAt}
                className="shrink-0 text-xs text-subtle-foreground tabular-nums"
              >
                {messageTime(message.sentAt)}
              </time>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 leading-[18px]">
            <Button
              intent="plain"
              size="text"
              aria-expanded={open}
              aria-label={open ? "Hide details" : "Show details"}
              onPress={() => setOpen((was) => !was)}
              className="max-w-full px-0 text-xs leading-[18px] [--btn-foreground:var(--color-muted-foreground)] hover:[--btn-foreground:var(--color-foreground)]"
            >
              <span className="truncate">To: {list(recipients) || "undisclosed recipients"}</span>
              <IconChevronDown className={open ? "rotate-180" : ""} />
            </Button>
            {threadLabels}
          </div>
        </div>
      </div>
      {open && <Details message={message} name={name} />}
    </header>
  );
}

function HeaderAction(props: { label: string; onPress: () => void; children: ReactNode }) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-xs"
        aria-label={props.label}
        className="text-subtle-foreground hover:text-foreground"
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}

function Details(props: {
  message: Message;
  name: (a: { name?: string | null; address: string }) => string;
}) {
  const { message } = props;
  const rows: [string, { name?: string | null; address: string }[]][] = [
    ["To", message.to],
    ["Cc", message.cc],
  ];
  return (
    <DescriptionList className="sm:grid-cols-[--spacing(20)_auto]">
      <DescriptionTerm>From</DescriptionTerm>
      <DescriptionDetails className="flex min-w-0 items-baseline gap-2">
        <span className="shrink-0">{message.fromName || message.fromAddress}</span>
        {message.fromName && (
          <span className="truncate text-muted-foreground">{message.fromAddress}</span>
        )}
      </DescriptionDetails>
      {rows
        .filter(([, people]) => people.length > 0)
        .map(([label, people]) => (
          <Row key={label} label={label}>
            <TagGroup aria-label={label} className="-ms-2">
              <TagList items={people.map((p) => ({ id: p.address, label: props.name(p) }))}>
                {(item) => <Recipient id={item.id} label={item.label} />}
              </TagList>
            </TagGroup>
          </Row>
        ))}
      {message.subject && <Row label="Subject">{message.subject}</Row>}
      <Row label="Date">
        <time dateTime={message.sentAt} className="tabular-nums">
          {FULL_DATE.format(new Date(message.sentAt))}
        </time>
      </Row>
    </DescriptionList>
  );
}

function Recipient({ id, label }: { id: string; label: string }) {
  const copy = () =>
    copyText(id, "Address").then((copied) => copied && appToast.success("Address copied"));
  return (
    <Tag id={id} textValue={label} onAction={copy} className="cursor-pointer hover:bg-secondary">
      <TooltipTrigger delay={400}>
        <span>{label}</span>
        <Tooltip>{id}</Tooltip>
      </TooltipTrigger>
    </Tag>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <DescriptionTerm>{label}</DescriptionTerm>
      <DescriptionDetails>{children}</DescriptionDetails>
    </>
  );
}

/** A reply sent from here that has not come back as a message yet: an island, dimmed. */
export function PendingItem({ send, card }: { send: PendingSend; card?: boolean | undefined }) {
  const failed = send.status === "failed";
  const label = failed
    ? `Not sent${send.error ? `: ${send.error}` : ""}`
    : send.status === "queued"
      ? "Queued"
      : "Sending…";
  return (
    <article aria-label="You, sending" className={card ? THREAD_CARD : SINGLE_EMAIL}>
      <header className="flex items-baseline gap-3 px-5 pt-4 pb-3">
        <span className="flex-1 text-sm font-medium">You</span>
        <span
          className={`text-xs ${failed ? "text-danger-subtle-foreground" : "text-subtle-foreground"}`}
        >
          {label}
        </span>
      </header>
      <div className={`${ISLAND_BODY} ${failed ? "" : "opacity-70"}`}>
        <Body text={send.text} />
      </div>
    </article>
  );
}

function Body({ text }: { text: string }) {
  return (
    <p className="text-sm/6 break-words whitespace-pre-wrap">
      {linkSegments(text).map((segment, index) =>
        segment.href ? (
          <Link
            // oxlint-disable-next-line react/no-array-index-key -- segments never reorder
            key={index}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {segment.text}
          </Link>
        ) : (
          segment.text
        ),
      )}
    </p>
  );
}
