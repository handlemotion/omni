import type { Thread, ThreadPage, ThreadSummary } from "@omni/client";
import type { InfiniteData, Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { filterOf, keys } from "./query-keys.ts";
import type { ThreadFilter, ThreadView } from "./types.ts";

type ThreadPages = InfiniteData<ThreadPage, string | null>;
export type Snapshot = [QueryKey, unknown][];

/**
 * Cancels in-flight thread fetches (so they cannot overwrite the edit) and records the lists
 * and the thread as they are now. A query still on its first fetch holds
 * nothing to overwrite and is left to land: cancelled, it would sit empty until something
 * refetched it, and opening an unread thread (mark read) refetches no list.
 */
export async function snapshotThread(client: QueryClient, threadId: string) {
  const loaded = (query: Query) => query.state.data !== undefined;
  await Promise.all([
    client.cancelQueries({ queryKey: keys.threadLists(), predicate: loaded }),
    client.cancelQueries({ queryKey: keys.thread(threadId), predicate: loaded }),
  ]);
  return [
    ...client.getQueriesData({ queryKey: keys.threadLists() }),
    [keys.thread(threadId), client.getQueryData(keys.thread(threadId))],
  ] satisfies Snapshot;
}

/**
 * Stops the fetches under each key (an answer from before a write would undo it) and keeps what
 * they hold, for `restoreQueries` when the write fails.
 */
export async function holdQueries(client: QueryClient, ...queryKeys: QueryKey[]) {
  await Promise.all(queryKeys.map((queryKey) => client.cancelQueries({ queryKey })));
  return queryKeys.flatMap((queryKey) => client.getQueriesData({ queryKey })) satisfies Snapshot;
}

export function restoreQueries(client: QueryClient, snapshot: Snapshot | undefined) {
  for (const [key, data] of snapshot ?? []) client.setQueryData(key, data);
}

/**
 * For a write's `onSettled`: true unless another write with `mutationKey` is still in flight. Only
 * the last one refetches, so an earlier answer can't show a later optimistic change undone.
 */
export const lastWrite = (client: QueryClient, mutationKey: QueryKey) =>
  client.isMutating({ mutationKey }) <= 1;

type ThreadPatch = Partial<ThreadSummary> & Partial<Thread>;

/**
 * What a triage action does to the cache before the server answers: patches the thread, and
 * takes it out of every list whose view it `leaves`. A mutation declares it as
 * `meta.optimistic`, so fetches that land while it is pending show it too.
 */
export interface ThreadEffect {
  threadId: string;
  patch: ThreadPatch;
  leaves?: (view: ThreadView | undefined, filter: ThreadFilter) => boolean;
}

/** Applies `effect` to every cached list and to the thread. */
export function applyEffect(client: QueryClient, { threadId, patch, leaves }: ThreadEffect) {
  patchThread(client, threadId, patch);
  if (leaves) removeFromLists(client, threadId, (filter) => leaves(filter.view, filter));
}

/**
 * The effects of the mail actions not yet settled, oldest first, except the one run with
 * `excluding` (its variables). A list fetched while one is pending predates it on the server.
 */
export function pendingEffects(client: QueryClient, excluding?: unknown) {
  return client
    .getMutationCache()
    .findAll({ mutationKey: keys.mail(), status: "pending" })
    .flatMap((mutation) => {
      const effect = mutation.meta?.optimistic;
      const { variables } = mutation.state;
      return effect && variables !== excluding ? [effect(variables as never)].flat() : [];
    });
}

/** A fetched list page, as it looks once the pending actions have landed. */
export function withPendingEffects(client: QueryClient, filter: ThreadFilter, page: ThreadPage) {
  return pendingEffects(client).reduce(
    (current, { threadId, patch, leaves }) => ({
      ...current,
      threads: current.threads.flatMap((row) => {
        if (row.id !== threadId) return [row];
        return leaves?.(filter.view, filter) ? [] : [{ ...row, ...patch }];
      }),
    }),
    page,
  );
}

/** A fetched thread, as it looks once the pending actions on it have landed. */
export function threadWithPendingEffects(client: QueryClient, thread: Thread) {
  return pendingEffects(client)
    .filter((effect) => effect.threadId === thread.id)
    .reduce((current, { patch }) => ({ ...current, ...patch }), thread);
}

/**
 * Undoes a failed action: puts back the cache as it was before it, then re-applies the actions
 * still pending since, so their threads don't come back with it. Lists first fetched while it
 * was pending are not in the snapshot, so the thread and every list refetch too.
 */
export function restoreFailed(
  client: QueryClient,
  snapshot: Snapshot | undefined,
  variables: { threadId: string },
) {
  restoreQueries(client, snapshot);
  for (const effect of pendingEffects(client, variables)) applyEffect(client, effect);
  void invalidateThread(client, variables.threadId);
}

/**
 * Applies a patch to the thread in every cached list and in its detail.
 */
export function patchThread(client: QueryClient, threadId: string, patch: ThreadPatch) {
  client.setQueriesData<ThreadPages>({ queryKey: keys.threadLists(), predicate: isList }, (data) =>
    mapRows(data, (row) => (row.id === threadId ? { ...row, ...patch } : row)),
  );
  client.setQueryData<Thread>(keys.thread(threadId), (thread) =>
    thread ? { ...thread, ...patch } : thread,
  );
}

/** Removes the thread from every cached list whose filter matches `where`. */
export function removeFromLists(
  client: QueryClient,
  threadId: string,
  where: (filter: ThreadFilter) => boolean,
) {
  for (const query of client
    .getQueryCache()
    .findAll({ queryKey: keys.threadLists(), predicate: isList })) {
    const filter = filterOf(query.queryKey);
    if (!filter || !where(filter)) continue;
    client.setQueryData<ThreadPages>(query.queryKey, (data) =>
      mapPages(data, (page) => ({
        ...page,
        threads: page.threads.filter((row) => row.id !== threadId),
      })),
    );
  }
}

/** Refetches what an action may have changed: lists, counts, and the thread itself. */
export function invalidateThread(client: QueryClient, threadId: string) {
  return Promise.all([
    client.invalidateQueries({ queryKey: keys.threadLists() }),
    client.invalidateQueries({ queryKey: keys.counts() }),
    client.invalidateQueries({ queryKey: keys.thread(threadId) }),
  ]);
}

const isList = (query: Query) => filterOf(query.queryKey) !== undefined;

function mapPages(data: ThreadPages | undefined, fn: (page: ThreadPage) => ThreadPage) {
  return Array.isArray(data?.pages) ? { ...data, pages: data.pages.map(fn) } : data;
}

function mapRows(data: ThreadPages | undefined, fn: (row: ThreadSummary) => ThreadSummary) {
  return mapPages(data, (page) => ({ ...page, threads: page.threads.map(fn) }));
}
