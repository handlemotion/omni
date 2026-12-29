import { useIsPreview, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ThreadBottomBar, ThreadTopBar } from "@/components/conversation/thread-bars.tsx";
import { ThreadPager, useThreadListIds } from "@/components/conversation/thread-pager.tsx";
import { ThreadPane } from "@/components/conversation/thread-pane.tsx";
import { useThreadActions } from "@/components/conversation/use-thread-actions.ts";
import { Screen } from "@/components/ui/screen.tsx";
import { idempotencyKey } from "@/lib/ids.ts";
import { useMarkRead, useThread } from "@/lib/mail.ts";

/**
 * A conversation, read top to bottom under its own bar (back, ⋯), with its actions floating in
 * Liquid Glass pills at the bottom. Swiping sideways moves through the list it was opened from;
 * pulling down or tapping back closes it. Opening or swiping onto an unread conversation marks
 * it read; a long-press peek does not.
 */
export default function ThreadScreen() {
  const { id, page, mailbox, label, q } = useLocalSearchParams<{
    id: string;
    page?: string;
    mailbox?: string;
    label?: string;
    q?: string;
  }>();
  const peeking = useIsPreview();
  const [activeId, setActiveId] = useState(id);
  useEffect(() => setActiveId(id), [id]);

  const { ids, index } = useThreadListIds({ activeId, page, mailbox, label, q });
  const thread = useThread(activeId);
  const actions = useThreadActions(page);
  useMarkReadOnOpen(activeId, thread.data?.read);

  const onIndex = useCallback(
    (next: number) => {
      const nextId = ids[next];
      if (nextId) setActiveId(nextId);
    },
    [ids],
  );
  const renderPane = useCallback(
    (threadId: string, isActive: boolean) => <ThreadPane threadId={threadId} isActive={isActive} />,
    [],
  );

  return (
    <Screen edges={[]}>
      {peeking || ids.length <= 1 ? (
        <ThreadPane threadId={activeId} isActive />
      ) : (
        <ThreadPager ids={ids} index={index} onIndex={onIndex} renderPane={renderPane} />
      )}
      <ThreadTopBar thread={thread.data} page={page} actions={actions} />
      {thread.data ? <ThreadBottomBar thread={thread.data} page={page} actions={actions} /> : null}
    </Screen>
  );
}

function useMarkReadOnOpen(threadId: string, read: boolean | undefined) {
  const markRead = useMarkRead();
  const peeking = useIsPreview();
  const seen = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (peeking || read === undefined || seen.current.has(threadId)) return;
    seen.current.add(threadId);
    if (!read) markRead.mutate({ threadId, key: idempotencyKey() });
  }, [threadId, read, markRead, peeking]);
}
