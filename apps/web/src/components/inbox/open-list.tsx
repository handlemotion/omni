import { createContext, use, useEffect } from "react";
import { usePrefetchThread } from "@/hooks/use-mail.ts";
import type { ThreadView } from "@/lib/types.ts";
import type { ListRow } from "./thread-list.tsx";

/** The rows of the list an open thread came from, and where each opens. */
export interface OpenList {
  rows: ListRow[];
  href: (threadId: string) => string;
  /** The list alone, with no thread open. */
  closeHref: string | undefined;
  /** The view the rows are from, when an action (Trash) can take a row out of it. */
  view: ThreadView | undefined;
}

export const OpenListContext = createContext<OpenList | null>(null);

/** The list behind the open thread, so it can be switched without the list on screen. */
export const useOpenList = () => use(OpenListContext);

/** Where to navigate when `threadId` leaves `list`: the next row, the previous one, or the empty list. */
export function nextThreadHref(
  list: Pick<OpenList, "href" | "closeHref"> & { rows: readonly { id: string }[] },
  threadId: string,
) {
  const at = list.rows.findIndex((row) => row.id === threadId);
  const next = at === -1 ? undefined : (list.rows[at + 1] ?? list.rows[at - 1]);
  return next ? list.href(next.id) : list.closeHref;
}

const AHEAD = [1, 2, -1];

/**
 * Once the open thread has loaded, fetches its neighbours in the list, so stepping through or
 * clearing the list opens each next thread from the cache.
 */
export function usePrefetchNeighbours(threadId: string, loaded: boolean) {
  const list = useOpenList();
  const prefetch = usePrefetchThread();
  const ids = list?.rows.map((r) => r.id);
  const at = ids?.indexOf(threadId) ?? -1;
  const neighbours = at === -1 ? "" : AHEAD.map((step) => ids?.[at + step] ?? "").join(" ");
  useEffect(() => {
    if (!loaded) return;
    for (const id of neighbours.split(" ")) if (id) prefetch(id);
  }, [loaded, neighbours, prefetch]);
}
