import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import {
  idempotencyHeader,
  type SearchResult,
  type Thread,
  type ThreadPage,
  type ThreadSummary,
  ApiError,
  isAuthError,
  opensFull,
  WARM_NEWEST,
} from "@omni/client";
import { useCallback, useEffect, useMemo } from "react";
import type { SymbolName } from "./symbols.ts";
import { api, call, inWorkspace } from "./api.ts";
import { keys } from "./query-keys.ts";
import { currentWorkspaceId } from "./workspace-id.ts";

const FIRST_PAGE_SIZE = 30;
const OLDER_PAGE_SIZE = 100;

export const mailboxesQuery = () =>
  queryOptions({
    queryKey: keys.mailboxes(),
    queryFn: ({ signal }) => call(api.mailboxes.$get({ query: {} }, { init: { signal } })),
    select: (data) => data.mailboxes,
    staleTime: 5 * 60_000,
  });

/** Unread inbox threads per mailbox, for the switcher's badges. */
export const countsQuery = () =>
  queryOptions({
    queryKey: keys.counts(),
    queryFn: ({ signal }) => call(api.counts.$get({ query: {} }, { init: { signal } })),
    select: (data) => data.counts,
  });

interface MailPageInfo {
  label: string;
  view: string;
  lane?: string;
  unread?: true;
  /** Its SF Symbol in the page menu. */
  icon: SymbolName;
  /** The list's title when it has nothing, as the web's empty state says it. */
  empty: string;
}

/** Mail's pages, as the web sidebar lists them: a view of the threads, and for two, a lane. */
export const MAIL_PAGES = {
  inbox: { label: "Inbox", view: "inbox", icon: "tray", empty: "Inbox zero" },
  unread: {
    label: "Unread",
    view: "inbox",
    unread: true,
    icon: "envelope.badge",
    empty: "Nothing unread",
  },
  needsReply: {
    label: "Needs reply",
    view: "inbox",
    lane: "needs_reply",
    icon: "bubble",
    empty: "Nothing needs a reply",
  },
  awaitingReply: {
    label: "Awaiting reply",
    view: "inbox",
    lane: "waiting_on_them",
    icon: "ellipsis.bubble",
    empty: "Not waiting on anyone",
  },
  archive: { label: "Archive", view: "archive", icon: "archivebox", empty: "Nothing archived" },
  all: { label: "All mail", view: "all", icon: "envelope", empty: "No mail yet" },
  sent: { label: "Sent", view: "sent", icon: "paperplane", empty: "Nothing sent yet" },
  trash: { label: "Trash", view: "trash", icon: "trash", empty: "Trash is empty" },
  spam: { label: "Spam", view: "spam", icon: "exclamationmark.triangle", empty: "No spam" },
} as const satisfies Record<string, MailPageInfo>;

export type MailPage = keyof typeof MAIL_PAGES;

export const isMailPage = (page: string | undefined): page is MailPage =>
  !!page && Object.hasOwn(MAIL_PAGES, page);

/**
 * A page's threads, newest first; without a mailbox, every one the person can open here. With
 * `label`, only those the person filed under that view of theirs.
 */
export const threadsQuery = (page: MailPage, mailboxId: string | undefined, label?: string) =>
  infiniteQueryOptions({
    queryKey: keys.threads(page, mailboxId, label),
    queryFn: ({ pageParam, signal }) => {
      const { view, ...rest } = MAIL_PAGES[page];
      const lane = "lane" in rest ? rest.lane : undefined;
      return call(
        api.threads.$get(
          {
            query: {
              view,
              ...(lane ? { lane } : {}),
              ...("unread" in rest ? { unread: "true" as const } : {}),
              ...(label ? { label } : {}),
              ...(mailboxId ? { mailboxId } : {}),
              ...(pageParam ? { cursor: pageParam } : {}),
              limit: String(pageParam ? OLDER_PAGE_SIZE : FIRST_PAGE_SIZE),
            },
          },
          { init: { signal } },
        ),
      );
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    select: (data) => data.pages.flatMap((one) => one.threads),
  });

export const useMailboxes = () => useQuery(mailboxesQuery());
export const useCounts = () => useQuery(countsQuery());
export const useThreads = (page: MailPage, mailboxId: string | undefined, label?: string) =>
  useInfiniteQuery(threadsQuery(page, mailboxId, label));

export { bySection, listTime, type Sectioned } from "@omni/mail-core/list-dates";

/** Mail search across the workspace, best match first. */
export const useSearch = (q: string) =>
  useQuery({
    queryKey: keys.search(q),
    queryFn: ({ signal }) =>
      call(api.search.$get({ query: { q, limit: "50" } }, { init: { signal } })),
    select: (data) => data.results,
    enabled: q.trim().length > 0,
    placeholderData: (previous) => previous,
  });

const THREAD_STALE_MS = 5 * 60_000;
const WARM_CONCURRENCY = 2;
const WARM_DELAY_MS = 120;

function seedMessageHtml(client: QueryClient, thread: Thread) {
  for (const message of thread.messages) {
    if (typeof message.html === "string") {
      client.setQueryData(messageHtmlQuery(thread.id, message.id).queryKey, message.html);
    }
  }
}

/** A thread with every message, each with only what its sender newly wrote. */
export const threadQuery = (threadId: string) =>
  queryOptions({
    queryKey: keys.thread(threadId),
    staleTime: THREAD_STALE_MS,
    queryFn: async ({ signal, client }) => {
      const thread = await call(
        api.threads[":id"].$get(
          { param: { id: threadId }, query: { includeHtml: "true" } },
          { init: { signal } },
        ),
      );
      seedMessageHtml(client, thread);
      return thread;
    },
  });

export const useThread = (threadId: string) => useQuery(threadQuery(threadId));

/** Finds a thread's list summary already cached in memory, so opening a cold thread draws its header at once. */
export function useThreadSummary(threadId: string) {
  const client = useQueryClient();
  return useMemo(() => {
    for (const [, data] of client.getQueriesData<InfiniteData<ThreadPage>>({
      queryKey: ["threads"],
    })) {
      for (const page of data?.pages ?? []) {
        const found = page.threads.find((item) => item.id === threadId);
        if (found) return found;
      }
    }
    return undefined as ThreadSummary | undefined;
  }, [client, threadId]);
}

/** One message's sanitized HTML, as the Worker serves it for a sandboxed view. */
export const messageHtmlQuery = (threadId: string, messageId: string) =>
  queryOptions({
    queryKey: [...keys.thread(threadId), "html", messageId],
    queryFn: async ({ signal }) => {
      const response = await api.threads[":id"].messages[":messageId"].html.$get(
        { param: { id: threadId, messageId } },
        { init: { signal } },
      );
      if (!response.ok) throw new ApiError(response.status, "the message didn't load");
      return response.text();
    },
    staleTime: Infinity,
  });

export const useMessageHtml = (threadId: string, messageId: string) =>
  useQuery(messageHtmlQuery(threadId, messageId));

function warmOneThread(client: QueryClient, threadId: string) {
  return client.fetchQuery({ ...threadQuery(threadId), staleTime: THREAD_STALE_MS }).then(
    (thread) => {
      for (const message of thread.messages.slice(-WARM_NEWEST)) {
        if (opensFull(message) && message.html === undefined) {
          void client.prefetchQuery(messageHtmlQuery(threadId, message.id));
        }
      }
      return undefined;
    },
    () => undefined,
  );
}

/**
 * Warms a thread before it opens, as the web does on hover: its messages and inlined HTML (or a
 * fallback HTML fetch for oversized messages), so the conversation renders whole at once.
 */
export function usePrefetchThread() {
  const client = useQueryClient();
  return useCallback((threadId: string) => void warmOneThread(client, threadId), [client]);
}

function needsWarming(client: QueryClient, threadId: string) {
  const state = client.getQueryState(keys.thread(threadId));
  if (!state) return true;
  if (state.fetchStatus === "fetching") return false;
  if (state.data === undefined || state.isInvalidated) return true;
  return Date.now() - state.dataUpdatedAt >= THREAD_STALE_MS;
}

/**
 * Quietly warms visible threads after the list settles, with bounded concurrency, so tapping an
 * email opens from cache instead of waiting on the network.
 */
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
          if (id) await warmOneThread(client, id);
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

/** One queue for every thread action, opening's mark-read included, so they land in order. */
export const MAIL_ACTIONS_SCOPE = { id: "mail-actions" };

/** Every thread action's `mutationKey`, so a settling one can tell whether others are still queued. */
export const MAIL_ACTIONS_KEY = ["mail-actions"] as const;

/**
 * After a thread action: the counts refetch, and once the last queued action settles, lists and
 * the affected thread (not every cached thread or message HTML) are invalidated so an earlier
 * refetch never overwrites a later optimistic edit. Opening a thread to mark it read passes
 * `refetchLists: false` so it doesn't cancel pagination or re-download every loaded page.
 */
export function settleMailAction(
  client: QueryClient,
  options: { threadId?: string; refetchLists?: boolean; refetchThread?: boolean } = {},
) {
  void client.invalidateQueries({ queryKey: keys.counts() });
  if (client.isMutating({ mutationKey: MAIL_ACTIONS_KEY }) > 1) return;
  const refetchType = options.refetchLists === false ? "none" : "active";
  void client.invalidateQueries({ queryKey: ["threads"], refetchType });
  void client.invalidateQueries({ queryKey: ["search"], refetchType });
  if (options.refetchThread === false) return;
  if (options.threadId) {
    void client.invalidateQueries({ queryKey: keys.thread(options.threadId), exact: true });
    return;
  }
  void client.invalidateQueries({
    queryKey: ["thread"],
    predicate: (query) => query.queryKey.length === 2,
  });
}

function patchThreadInPages(data: InfiniteData<ThreadPage> | undefined, threadId: string) {
  if (!data) return data;
  let changed = false;
  const pages = data.pages.map((page) => {
    const idx = page.threads.findIndex((t) => t.id === threadId);
    const found = idx >= 0 ? page.threads[idx] : undefined;
    if (!found?.unread) return page;
    changed = true;
    const threads = page.threads.slice();
    threads[idx] = { ...found, read: true, unread: false };
    return { ...page, threads };
  });
  return changed ? { ...data, pages } : data;
}

function patchThreadInSearch(data: { results: SearchResult[] } | undefined, threadId: string) {
  if (!data) return data;
  const idx = data.results.findIndex((hit) => hit.threadId === threadId);
  const found = idx >= 0 ? data.results[idx] : undefined;
  if (!found?.unread) return data;
  const results = data.results.slice();
  results[idx] = { ...found, unread: false };
  return { ...data, results };
}

interface MarkRead {
  threadId: string;
  key: string;
}

/**
 * Marks a thread read, as opening it does on the web: the list row and the counts follow at once,
 * and a retry reuses the same idempotency key.
 */
export function useMarkRead() {
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ threadId, key, workspace }: MarkRead & { workspace: string | null }) =>
      call(
        api.threads[":id"].state.$patch(
          { param: { id: threadId }, header: idempotencyHeader(key), json: { read: true } },
          inWorkspace(workspace),
        ),
      ),
    retry: (count, error) => !isAuthError(error) && count < 2,
    mutationKey: MAIL_ACTIONS_KEY,
    scope: MAIL_ACTIONS_SCOPE,
    onMutate: async ({ threadId, workspace }) => {
      await client.cancelQueries({ queryKey: keys.thread(threadId), exact: true });
      const snapshot: [QueryKey, unknown][] = [
        ...client.getQueriesData<InfiniteData<ThreadPage>>({ queryKey: ["threads"] }),
        ...client.getQueriesData({ queryKey: ["search"] }),
        [keys.thread(threadId), client.getQueryData(keys.thread(threadId))],
      ];
      client.setQueryData<Thread>(keys.thread(threadId), (thread) =>
        thread && !thread.read ? { ...thread, read: true } : thread,
      );
      client.setQueriesData<InfiniteData<ThreadPage>>({ queryKey: ["threads"] }, (data) =>
        patchThreadInPages(data, threadId),
      );
      client.setQueriesData<{ results: SearchResult[] }>({ queryKey: ["search"] }, (data) =>
        patchThreadInSearch(data, threadId),
      );
      return { snapshot, workspace };
    },
    onError: (_error, _vars, context) => {
      if (context?.workspace === currentWorkspaceId()) {
        for (const [key, data] of context.snapshot) client.setQueryData(key, data);
      }
    },
    onSettled: (_data, error, { threadId }) =>
      settleMailAction(client, {
        threadId,
        refetchLists: false,
        refetchThread: Boolean(error),
      }),
  });
  const { mutate } = mutation;
  return useMemo(
    () => ({ mutate: (vars: MarkRead) => mutate({ ...vars, workspace: currentWorkspaceId() }) }),
    [mutate],
  );
}
