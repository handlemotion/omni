import type { Message, Thread } from "@omni/client";
import { isReplySubject, normalizeSubject } from "@omni/mail-core/subject";
import type { FetchStatus } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";
import { IconArrowDown } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { ShowMore } from "@/components/ui/show-more";
import { usePrefetchNeighbours } from "@/components/inbox/open-list";
import { OfflineState } from "@/components/errors/error-screen";
import { useRetryNow } from "@/hooks/use-connectivity.ts";
import { useAllMailboxes, useThread } from "@/hooks/use-mail.ts";
import { useFollowMerge } from "@/hooks/use-realtime.ts";
import { useMarkReadOnOpen } from "@/hooks/use-mail-actions.ts";
import { classify } from "@/lib/failure.ts";
import { ComposerProvider, useComposerState } from "../compose/composer-state.tsx";
import { FloatingCopyCode } from "../compose/floating-actions.tsx";
import { ConversationHeader, ThreadLabels } from "./conversation-header.tsx";
import { FloatingPager, useReaderView } from "./email-view.tsx";
import { AddedLine, MessageItem, PendingItem, scrollToMessage } from "./message.tsx";
import { READING } from "./reading.ts";

const LazyReplyComposer = lazy(() =>
  import("../compose/composer.tsx").then((m) => ({ default: m.ReplyComposer })),
);

function ReplyComposerSlot(props: { thread: Thread; inline?: boolean }) {
  const { email } = useComposerState();
  if (!email) return null;
  return (
    <Suspense fallback={null}>
      <LazyReplyComposer {...props} />
    </Suspense>
  );
}

const FOLD_OVER = 12;
const KEEP_FIRST = 1;
const KEEP_LAST = 8;

/**
 * The open conversation, in its island over the list: its actions and subject, then the messages
 * oldest first, ending at the newest. The reply box is a card after the newest message, or docked
 * at the bottom of a single email.
 */
export function Conversation({ threadId }: { threadId: string }) {
  const { thread, pending, error, fetchStatus } = useThread(threadId);
  useMarkReadOnOpen(thread);
  usePrefetchNeighbours(threadId, !!thread);
  const shared = useAllMailboxes().data?.find((m) => m.id === thread?.mailboxId)?.kind === "shared";
  const navigate = useNavigate();
  useFollowMerge(
    threadId,
    (into) =>
      void navigate({
        to: ".",
        params: (params: Record<string, string>) => ({ ...params, threadId: into }),
        search: (search: Record<string, unknown>) => search,
        replace: true,
      } as never),
  );
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const reader = useReaderView(threadId, thread, isSingleEmail(thread, pending.length));
  const single = reader.view === "email";
  const atBottom = useRef(true);
  const chasingBottom = useRef(false);
  const chaseAttempts = useRef(0);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const toEnd = (behavior: ScrollBehavior = "auto") => {
    const el = scroller.current;
    if (!el) return;
    const top = single ? 0 : Math.max(0, el.scrollHeight - el.clientHeight);
    el.scrollTo({ top, behavior });
  };
  const jumpToLatest = () => {
    if (single) return toEnd("smooth");
    chasingBottom.current = true;
    chaseAttempts.current = 0;
    toEnd("smooth");
  };
  useLayoutEffect(() => {
    atBottom.current = true;
    chasingBottom.current = false;
    setIsAtBottom(true);
    toEnd();
  }, [threadId, reader.view, single ? reader.email?.id : undefined]);
  useLayoutEffect(() => {
    if (atBottom.current) toEnd();
  }, [thread?.messages.length, pending.length]);
  useLayoutEffect(() => {
    const el = scroller.current;
    const body = content.current;
    if (!el || !body || single) return;
    const cancel = () => {
      chasingBottom.current = false;
    };
    const settle = () => {
      if (!chasingBottom.current) return;
      if (el.scrollHeight - el.scrollTop - el.clientHeight <= 4) {
        chasingBottom.current = false;
        return;
      }
      if (++chaseAttempts.current > 4) {
        chasingBottom.current = false;
        return;
      }
      toEnd(chaseAttempts.current === 1 ? "smooth" : "auto");
    };
    const observer = new ResizeObserver(() => {
      if (chasingBottom.current || atBottom.current) toEnd("auto");
    });
    observer.observe(body);
    el.addEventListener("wheel", cancel, { passive: true });
    el.addEventListener("touchstart", cancel, { passive: true });
    el.addEventListener("pointerdown", cancel, { passive: true });
    el.addEventListener("scrollend", settle);
    return () => {
      observer.disconnect();
      el.removeEventListener("wheel", cancel);
      el.removeEventListener("touchstart", cancel);
      el.removeEventListener("pointerdown", cancel);
      el.removeEventListener("scrollend", settle);
    };
  }, [threadId, single]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottom.current = bottom;
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 4) chasingBottom.current = false;
    setIsAtBottom(bottom);
  };

  if (!thread) return <ConversationPlaceholder fetchStatus={fetchStatus} error={error} />;
  const subject = threadSubject(thread) ?? "";
  const sharedSubject = sharedThreadSubject(thread);

  return (
    <section aria-label="Conversation" className={SECTION}>
      <ConversationHeader thread={thread} hideLabels={!!sharedSubject} />
      <ComposerProvider
        key={threadId}
        threadId={threadId}
        messages={thread.messages}
        shared={shared}
      >
        <div
          ref={scroller}
          onScroll={onScroll}
          className={`${SCROLLER} overflow-y-auto overscroll-y-contain`}
        >
          <Column ref={content} single={single}>
            {sharedSubject && (
              <div
                className={`flex flex-col gap-2.5 ${single ? "px-5 pt-5 pb-1" : "px-2 pt-2 pb-1"}`}
              >
                <Heading
                  level={2}
                  className="text-xl/7 font-semibold tracking-tight break-words text-foreground"
                >
                  {sharedSubject}
                </Heading>
                <ThreadLabels thread={thread} />
              </div>
            )}
            <Timeline
              key={threadId}
              thread={thread}
              messages={reader.shown}
              single={single}
              subject={subject}
              sharedSubject={!!sharedSubject}
            />
            {pending.map((send) => (
              <PendingItem key={send.key} send={send} card={!single} />
            ))}
          </Column>
          <Foot
            thread={thread}
            reader={single ? reader : undefined}
            showLatest={!single && !isAtBottom}
            onScrollToLatest={jumpToLatest}
          />
        </div>
      </ComposerProvider>
    </section>
  );
}

function Foot({
  thread,
  reader,
  showLatest,
  onScrollToLatest,
}: {
  thread: Thread;
  reader: { index: number; email: Message | undefined; move: (step: number) => void } | undefined;
  showLatest: boolean;
  onScrollToLatest: () => void;
}) {
  return (
    <div className="pointer-events-none sticky bottom-0 mx-auto w-full max-w-3xl shrink-0 *:pointer-events-auto">
      {showLatest && (
        <div className="pointer-events-none flex justify-center pb-4">
          <Button
            intent="plain"
            isCircle
            onPress={onScrollToLatest}
            className="pointer-events-auto h-8 gap-1.5 border border-background bg-secondary px-3.5 text-sm font-normal text-foreground shadow-none hover:bg-well-hover"
          >
            <span>Latest</span>
            <IconArrowDown className="size-3.5" />
          </Button>
        </div>
      )}
      {reader && (
        <FloatingPager index={reader.index} count={thread.messages.length} onMove={reader.move} />
      )}
      <FloatingCopyCode thread={thread} messageId={reader?.email?.id} />
      {reader && <ReplyComposerSlot thread={thread} />}
    </div>
  );
}

function isSingleEmail(thread: Thread | undefined, pending: number) {
  return thread?.messages.length === 1 && !pending;
}

const SECTION = "relative flex min-w-0 flex-1 flex-col";
const SCROLLER = "flex min-h-0 flex-1 flex-col";
const COLUMN_SINGLE = `flex grow flex-col ${READING}`;
const COLUMN_THREAD = `flex grow flex-col gap-3 px-3 ${READING}`;

function Column({
  ref,
  single,
  children,
}: {
  ref?: React.Ref<HTMLDivElement>;
  single: boolean;
  children: ReactNode;
}) {
  const composer = useComposerState();
  const replying = !single && composer.email;
  return (
    <div
      ref={ref}
      className={`${single ? COLUMN_SINGLE : `${COLUMN_THREAD} pt-3`} ${replying ? "pb-6" : "pb-20"}`}
    >
      {children}
    </div>
  );
}

function ConversationPlaceholder(props: { fetchStatus: FetchStatus; error: unknown }) {
  const waitingForConnection = props.fetchStatus === "paused";
  const failedOffline = !!props.error && classify(props.error).kind === "offline";
  if (waitingForConnection || failedOffline) return <ConversationOffline />;
  if (props.error) throw props.error;
  return <ConversationSkeleton />;
}

function ConversationOffline() {
  const retry = useRetryNow();
  return (
    <section aria-label="Conversation" className={SECTION}>
      <OfflineState retry={retry} />
    </section>
  );
}

function ConversationSkeleton() {
  return (
    <section aria-label="Conversation" className={SECTION}>
      <Skeleton
        loading
        label="Loading conversation"
        className={SECTION}
        skeleton={
          <>
            <div className="shrink-0 border-b border-foreground/6 bg-background">
              <div className="flex h-bar items-center gap-1.5 px-2 md:ps-5 md:pe-3.5">
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className={i === 3 ? "ms-auto" : undefined}>
                    <SkeletonBox width={28} height={28} radius={8} />
                  </span>
                ))}
              </div>
              <div className={`pt-6 pb-5 ${READING}`}>
                <SkeletonBox width="55%" height={21} />
              </div>
            </div>
            <div className={`${SCROLLER} overflow-hidden`}>
              <div className={COLUMN_THREAD}>
                <MessageBones width="55%" />
                <MessageBones width="25%" />
                <MessageBones width="40%" />
              </div>
            </div>
          </>
        }
      >
        {null}
      </Skeleton>
    </section>
  );
}

function MessageBones({ width }: { width: string }) {
  return (
    <div className="flex p-5">
      <div className="flex flex-1 flex-col gap-2">
        <SkeletonBox width={120} height={10} />
        <SkeletonBox width={180} height={10} />
        <SkeletonBox width={width} height={36} radius={8} />
      </div>
    </div>
  );
}

function Timeline(props: {
  thread: Thread;
  messages: Message[];
  single: boolean;
  subject: string;
  sharedSubject: boolean;
}) {
  const { thread, messages, single, subject, sharedSubject } = props;
  const composer = useComposerState();
  const [unfolded, setUnfolded] = useState(false);
  const show = (id: string) => {
    if (scrollToMessage(id)) return;
    setUnfolded(true);
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToMessage(id)));
  };
  const replyTargetId =
    !single && composer.email
      ? (composer.forwardId ?? composer.replyToId ?? messages.at(-1)?.id)
      : undefined;
  const byHeader = new Map(messages.map((m) => [m.messageIdHeader, m]));
  const sorted = messages.toSorted((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  const entries: { at: string; key: string; node: ReactNode }[] = sorted.map((message, index) => ({
    at: message.sentAt,
    key: message.id,
    node: (
      <>
        <AddedLine message={message} />
        <MessageItem
          threadId={thread.id}
          message={message}
          self={thread.mailboxAddress}
          subject={subject}
          isFirst={!sharedSubject && index === 0}
          hideSubject={sharedSubject}
          card={!single}
          repliedTo={message.inReplyTo ? byHeader.get(message.inReplyTo) : undefined}
          onShow={show}
        />
        {replyTargetId === message.id && <ReplyComposerSlot thread={thread} inline />}
      </>
    ),
  }));

  const targetFolded =
    !!replyTargetId &&
    entries.length > FOLD_OVER &&
    !entries.slice(0, KEEP_FIRST).some((e) => e.key === replyTargetId) &&
    !entries.slice(-KEEP_LAST).some((e) => e.key === replyTargetId);
  const fold = !unfolded && !targetFolded && entries.length > FOLD_OVER;
  const head = fold ? entries.slice(0, KEEP_FIRST) : entries;
  const tail = fold ? entries.slice(-KEEP_LAST) : [];
  const hidden = entries.length - head.length - tail.length;

  const render = (entry: (typeof entries)[number]) => <Entry key={entry.key}>{entry.node}</Entry>;
  return (
    <>
      {head.map(render)}
      {fold && (
        <div className="px-1 py-1">
          <ShowMore isSelected={false} onChange={() => setUnfolded(true)}>
            {hidden} earlier
          </ShowMore>
        </div>
      )}
      {tail.map(render)}
    </>
  );
}

function Entry({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 [contain-intrinsic-size:auto_160px] [content-visibility:auto]">
      {children}
    </div>
  );
}

function threadSubject(thread: Thread | undefined) {
  return thread?.messages.at(-1)?.subject || thread?.messages[0]?.subject || undefined;
}

function sharedThreadSubject(thread: Thread) {
  const keys = new Set(thread.messages.map((m) => normalizeSubject(m.subject || "")));
  if (keys.size !== 1) return undefined;
  const [only] = keys;
  if (!only) return undefined;
  const clean = thread.messages.find((m) => m.subject && !isReplySubject(m.subject));
  return clean?.subject || threadSubject(thread);
}
