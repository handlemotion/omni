import { useMemo, useSyncExternalStore } from "react";
import { accountFilter, hiddenAccounts, showAccounts, shownAccounts } from "../lib/accounts.ts";
import { useCounts, useMailboxes } from "./use-mail.ts";

/**
 * The workspace's email accounts and the ones picked in the top bar. `filter` is the picked ids
 * for a list's query, undefined while every account shows; `show(ids)` picks.
 */
export function useAccounts() {
  const { data } = useMailboxes();
  const hidden = useSyncExternalStore(hiddenAccounts.subscribe, hiddenAccounts.get);
  return useMemo(() => {
    const accounts = data ?? [];
    return {
      accounts,
      shown: shownAccounts(accounts, hidden),
      filter: accountFilter(accounts, hidden),
      show: (ids: ReadonlySet<string>) => showAccounts(accounts, ids),
    };
  }, [data, hidden]);
}

/** Unread counts of the accounts shown. */
export function useShownCounts() {
  const { filter } = useAccounts();
  const counts = useCounts().data?.counts ?? [];
  return filter ? counts.filter((count) => filter.includes(count.mailboxId)) : counts;
}
