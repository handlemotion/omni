import type { ThreadSummary } from "@omni/client";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { threadsQuery } from "../lib/mail-queries.ts";
import { keys } from "../lib/query-keys.ts";
import { senderLabel } from "../lib/threads.ts";

const LIMIT = 8;

/** A thread as the menu lists it. */
export interface MailHit {
  id: string;
  subject: string;
  sender: string;
}

export const toHit = (thread: ThreadSummary) => {
  const hit: MailHit = { id: thread.id, subject: thread.subject, sender: senderLabel(thread) };
  return hit;
};

function cachedThreads(client: QueryClient) {
  const out: ThreadSummary[] = [];
  for (const query of client.getQueryCache().findAll({ queryKey: keys.threadLists() })) {
    if (query.state.isInvalidated) continue;
    const data = query.state.data as { pages?: { threads?: ThreadSummary[] }[] } | undefined;
    for (const page of data?.pages ?? []) out.push(...(page.threads ?? []));
  }
  return out;
}

function useCacheVersion(client: QueryClient) {
  const [version, setVersion] = useState(0);
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        if (
          event.type === "updated" &&
          (event.action.type === "success" || event.action.type === "invalidate")
        )
          setVersion((v) => v + 1);
      }),
    [client],
  );
  return version;
}

/** Warms the cache for immediate inbox search. */
export function useWarmCommandSearch() {
  const client = useQueryClient();
  useEffect(() => {
    void client.prefetchInfiniteQuery(threadsQuery({ view: "inbox" }));
  }, [client]);
}

/** The threads on hand whose subject or sender holds `text`; `/mail/search` asks the server. */
export function useCommandSearch(text: string) {
  const client = useQueryClient();
  const version = useCacheVersion(client);
  const needle = text.trim().toLowerCase();

  return useMemo(() => {
    void version;
    const hits = new Map<string, MailHit>();
    if (!needle) return [];
    for (const thread of cachedThreads(client)) {
      if (hits.size === LIMIT) break;
      const hit = toHit(thread);
      if (`${hit.subject} ${hit.sender}`.toLowerCase().includes(needle)) hits.set(hit.id, hit);
    }
    return [...hits.values()];
  }, [version, client, needle]);
}
