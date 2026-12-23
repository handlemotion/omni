import type { Message, Thread } from "@omni/client";
import type { FetchStatus } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton, SkeletonBox } from "skullet/react";
import { IconArrowDown } from "@/components/icons/central";
import { BAR, useInShellPanel } from "@/components/shell/shell-panel";
import { Button } from "@/components/ui/button";
import { ShowMore } from "@/components/ui/show-more";
import { usePrefetchNeighbours } from "@/components/inbox/open-list";
import { OfflineState } from "@/components/errors/error-screen";
import { useRetryNow } from "@/hooks/use-connectivity.ts";
import { useFullScreen } from "@/hooks/use-full-screen.ts";
import { useAllMailboxes, useThread } from "@/hooks/use-mail.ts";
import { useFollowMerge } from "@/hooks/use-realtime.ts";
import { useMarkReadOnOpen } from "@/hooks/use-mail-actions.ts";
import { classify } from "@/lib/failure.ts";
import { ReplyComposer } from "../compose/composer.tsx";
import { ComposerProvider, useComposerState } from "../compose/composer-state.tsx";
import { FloatingCopyCode } from "../compose/floating-actions.tsx";
import { ConversationHeader } from "./conversation-header.tsx";
import { FloatingPager, useReaderView } from "./email-view.tsx";
import { AddedLine, MessageItem, PendingItem, messageAnchor, scrollToMessage } from "./message.tsx";

const FOLD_OVER = 12;
const KEEP_FIRST = 1;
const KEEP_LAST = 8;

/**
 * The open conversation beside the list: its actions and subject, then the messages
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
  const [fullScreen] = useFullScreen();
  const inPanel = useInShellPanel();
  const scroller = useRef<HTMLDivElement>(null);
  const reader = useReaderView(threadId, thread, isSingleEmail(thread, pending.length));
  const single = reader.view === "email";
  const atBottom = useRef(true);
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  const toEnd = (behavior: ScrollBehavior = "auto") =>
    scroller.current?.scrollTo({ top: single ? 0 : scroller.current.scrollHeight, behavior });
  useLayoutEffect(() => {
    atBottom.current = true;
    setIsAtBottom(true);
    setActiveIndex(Math.max(0, (thread?.messages.length ?? 1) - 1));
    toEnd();
  }, [threadId, reader.view, single ? reader.email?.id : undefined]);
  useLayoutEffect(() => {
    if (atBottom.current) {
      toEnd();
      setActiveIndex(Math.max(0, (thread?.messages.length ?? 1) - 1));
    }
  }, [thread?.messages.length, pending.length]);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottom.current = bottom;
    setIsAtBottom(bottom);
    if (!single && thread && thread.messages.length > 1) {
      setActiveIndex(visibleMessageIndex(el, thread.messages, bottom));
    }
  };

  if (!thread) return <ConversationPlaceholder fetchStatus={fetchStatus} error={error} />;
  const subject = threadSubject(thread) ?? "";
  const edge = inPanel || fullScreen ? "" : "border-s";
  const total = thread.messages.length;
  const current = single ? reader.index + 1 : Math.min(activeIndex, Math.max(0, total - 1)) + 1;

  return (
    <section aria-label="Conversation" className={SECTION}>
      <ConversationHeader thread={thread} subject={subject} position={{ current, total }} />
      <ComposerProvider
        key={threadId}
        threadId={threadId}
        messages={thread.messages}
        shared={shared}
      >
        <div
          ref={scroller}
          onScroll={onScroll}
          className={`${SCROLLER} overflow-y-auto overscroll-none ${edge}`}
        >
          <Column single={single}>
            <Timeline key={threadId} thread={thread} messages={reader.shown} flat={single} />
            {pending.map((send) => (
              <PendingItem key={send.key} send={send} />
            ))}
          </Column>
          <Foot
            thread={thread}
            reader={single ? reader : undefined}
            showLatest={!single && !isAtBottom}
            onScrollToLatest={() => toEnd("smooth")}
          />
        </div>
      </ComposerProvider>
    </section>
  );
}

function visibleMessageIndex(el: HTMLDivElement, messages: readonly Message[], atBottom: boolean) {
  if (atBottom) return messages.length - 1;
  const cutoff = el.getBoundingClientRect().top + 80;
  let current = 0;
  for (const [i, message] of messages.entries()) {
    const node = document.getElementById(messageAnchor(message.id));
    if (!node) continue;
    if (node.getBoundingClientRect().top <= cutoff) current = i;
    else break;
  }
  return current;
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
    <div className="pointer-events-none sticky bottom-0 w-full shrink-0 *:pointer-events-auto">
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
      {reader && <ReplyComposer thread={thread} />}
    </div>
  );
}

function isSingleEmail(thread: Thread | undefined, pending: number) {
  return thread?.messages.length === 1 && !pending;
}

const SECTION = "flex min-w-0 flex-1 flex-col";
const SCROLLER = "flex min-h-0 flex-1 flex-col";
const COLUMN = "flex w-full grow flex-col";
const PAGE = "flex w-full grow flex-col gap-6 px-4 pt-5";

function Column({ single, children }: { single: boolean; children: ReactNode }) {
  const composer = useComposerState();
  const inPanel = useInShellPanel();
  const replying = !single && composer.email;
  const look = single ? `${PAGE} ${inPanel ? "pb-20" : ""}` : COLUMN;
  return (
    <div className={`${look} ${replying ? "pb-6" : single && inPanel ? "" : "pb-20"}`}>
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
    <section
      aria-label="Conversation"
      className={`${SECTION} ${useInShellPanel() ? "" : "border-s"}`}
    >
      <OfflineState retry={retry} />
    </section>
  );
}

function ConversationSkeleton() {
  return (
    <section
      aria-label="Conversation"
      className={`${SECTION} ${useInShellPanel() ? "" : "border-s"}`}
    >
      <Skeleton
        loading
        label="Loading conversation"
        className={SECTION}
        skeleton={
          <>
            <div className={`shrink-0 ${BAR}`}>
              <div className="flex h-bar items-center gap-1.5 px-2">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <span key={i} className={i === 3 ? "ms-auto" : undefined}>
                    <SkeletonBox width={28} height={28} radius={8} />
                  </span>
                ))}
              </div>
              <div className="ps-3.5 pe-4 pt-2 pb-4">
                <SkeletonBox width="55%" height={21} />
              </div>
            </div>
            <div className={`${SCROLLER} overflow-hidden`}>
              <div className={COLUMN}>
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
    <div className="flex gap-3 border-b px-4 py-5">
      <SkeletonBox width={32} height={32} radius={6} />
      <div className="flex flex-1 flex-col gap-2">
        <SkeletonBox width={120} height={10} />
        <SkeletonBox width={180} height={10} />
        <SkeletonBox width={width} height={36} radius={8} />
      </div>
    </div>
  );
}

function Timeline(props: { thread: Thread; messages: Message[]; flat?: boolean }) {
  const { thread, messages, flat } = props;
  const composer = useComposerState();
  const [unfolded, setUnfolded] = useState(false);
  const show = (id: string) => {
    if (scrollToMessage(id)) return;
    setUnfolded(true);
    requestAnimationFrame(() => requestAnimationFrame(() => scrollToMessage(id)));
  };
  const replyTargetId =
    !flat && composer.email
      ? (composer.forwardId ?? composer.replyToId ?? messages.at(-1)?.id)
      : undefined;
  const lastMessageId = messages.at(-1)?.id;
  const byHeader = new Map(messages.map((m) => [m.messageIdHeader, m]));
  const entries: { at: string; key: string; row?: boolean; node: ReactNode }[] = messages.map(
    (message) => ({
      at: message.sentAt,
      key: message.id,
      row: true,
      node: (
        <>
          <AddedLine message={message} />
          <MessageItem
            threadId={thread.id}
            message={message}
            self={thread.mailboxAddress}
            flat={flat}
            repliedTo={message.inReplyTo ? byHeader.get(message.inReplyTo) : undefined}
            onShow={show}
            last={message.id === lastMessageId}
            footer={
              replyTargetId === message.id ? (
                <div className="px-4 pt-3 pb-5">
                  <ReplyComposer thread={thread} inline />
                </div>
              ) : undefined
            }
          />
        </>
      ),
    }),
  );
  entries.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));

  const targetFolded =
    !!replyTargetId &&
    entries.length > FOLD_OVER &&
    !entries.slice(0, KEEP_FIRST).some((e) => e.key === replyTargetId) &&
    !entries.slice(-KEEP_LAST).some((e) => e.key === replyTargetId);
  const fold = !unfolded && !targetFolded && entries.length > FOLD_OVER;
  const head = fold ? entries.slice(0, KEEP_FIRST) : entries;
  const tail = fold ? entries.slice(-KEEP_LAST) : [];
  const hidden = entries.length - head.length - tail.length;

  const render = (entry: (typeof entries)[number]) => (
    <Entry key={entry.key} kind={flat ? "page" : entry.row ? "row" : "line"}>
      {entry.node}
    </Entry>
  );
  return (
    <>
      {head.map(render)}
      {fold && (
        <div className={flat ? undefined : "border-b px-4 py-3"}>
          <ShowMore isSelected={false} onChange={() => setUnfolded(true)}>
            {hidden} earlier
          </ShowMore>
        </div>
      )}
      {tail.map(render)}
    </>
  );
}

const ENTRY = {
  page: "-m-1.5 gap-3 p-1.5",
  row: "",
  line: "gap-3 px-4 py-3",
};

function Entry({ kind, children }: { kind: keyof typeof ENTRY; children: ReactNode }) {
  return (
    <div
      className={`flex flex-col [contain-intrinsic-size:auto_160px] [content-visibility:auto] ${ENTRY[kind]}`}
    >
      {children}
    </div>
  );
}

function threadSubject(thread: Thread | undefined) {
  return thread?.messages.at(-1)?.subject || thread?.messages[0]?.subject || undefined;
}
