import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  keepPreviousData,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import {
  countsQuery,
  allMailboxesQuery,
  mailboxesQuery,
  searchQuery,
  THREAD_STALE_MS,
  threadQuery,
  threadsQuery,
} from "../lib/mail-queries.ts";
import { warmThreadHtml } from "../lib/message-html.ts";
import type { PendingSend } from "../lib/pending.ts";
import { keys } from "../lib/query-keys.ts";
import type { ThreadFilter } from "../lib/types.ts";

/** Mailboxes the member can see. */
export function useMailboxes() {
  return useQuery(mailboxesQuery());
}

/** Every mailbox the user can open, in every workspace, each with its `orgId`. */
export function useAllMailboxes() {
  return useQuery(allMailboxesQuery());
}

/** Unread counts per mailbox and lane, for badges. Refetches whenever mail changes. */
export function useCounts() {
  return useQuery(countsQuery());
}

/** One thread list, newest first. */
export function useThreads(filter: ThreadFilter) {
  const query = useInfiniteQuery(threadsQuery(filter));
  const threads = useMemo(
    () => query.data?.pages.flatMap((page) => page.threads) ?? [],
    [query.data],
  );
  return { ...query, threads };
}

/**
 * A thread with its messages, plus `pending`: replies sent from this app that have not come
 * back as messages yet (newest last). Render them after `thread.messages`.
 */
export function useThread(threadId: string) {
  const query = useQuery(threadQuery(threadId));
  const pending = usePendingSends(threadId);
  return { ...query, thread: query.data, pending };
}

/** Replies waiting to arrive, with their status (`sending`, `queued`, `failed`). */
export function usePendingSends(threadId: string) {
  return (
    useQuery({
      queryKey: keys.pending(threadId),
      queryFn: () => [] as PendingSend[],
      initialData: [] as PendingSend[],
    }).data ?? []
  );
}

/** Mail search: one row per thread, best match first. Disabled for an empty query. */
export function useSearch(q: string, mailbox?: string) {
  return useQuery({ ...searchQuery(q, mailbox), placeholderData: keepPreviousData });
}

const WARM_CONCURRENCY = 2;
const WARM_DELAY_MS = 150;

function warmOne(client: QueryClient, threadId: string) {
  return client
    .fetchQuery({ ...threadQuery(threadId), staleTime: THREAD_STALE_MS })
    .then(warmThreadHtml, () => undefined);
}

function needsWarming(client: QueryClient, threadId: string) {
  const state = client.getQueryState(keys.thread(threadId));
  if (!state) return true;
  if (state.fetchStatus === "fetching") return false;
  if (state.data === undefined || state.isInvalidated) return true;
  return Date.now() - state.dataUpdatedAt >= THREAD_STALE_MS;
}

/**
 * Returns a function that warms a thread before it opens: its messages in the query cache and
 * the HTML of its newest full messages in the browser's cache, so it renders without waiting.
 * Called on a row's hover, on j/k, and for the open thread's neighbours.
 */
export function usePrefetchThread() {
  const client = useQueryClient();
  return useCallback((threadId: string) => void warmOne(client, threadId), [client]);
}

/** Quietly warms the top visible rows of a list once it settles, with bounded concurrency. */
export function useWarmThreads(threadIds: readonly string[]) {
  const client = useQueryClient();
  const key = threadIds.join(",");
  useEffect(() => {
    if (!key) return;
    const stop = { active: true };
    const ids = key.split(",");
    const timer = setTimeout(() => {
      const queue = ids.filter((id) => needsWarming(client, id));
      if (queue.length === 0) return;
      let cursor = 0;
      const run = async () => {
        while (stop.active && cursor < queue.length) {
          const id = queue[cursor++];
          if (id) await warmOne(client, id);
        }
      };
      const workers = Math.min(WARM_CONCURRENCY, queue.length);
      for (let i = 0; i < workers; i++) void run();
    }, WARM_DELAY_MS);
    return () => {
      stop.active = false;
      clearTimeout(timer);
    };
  }, [client, key]);
}
