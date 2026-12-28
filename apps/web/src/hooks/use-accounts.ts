import { useMemo, useSyncExternalStore } from "react";
import {
  accountFilter,
  selectAccount,
  selectedAccountId,
  selectedAccounts,
  shownAccounts,
} from "../lib/accounts.ts";
import { useCounts, useMailboxes } from "./use-mail.ts";

/**
 * The workspace's email accounts and the one picked in the top bar. `filter` is the picked id
 * for a list's query, undefined while every account shows; `select(id)` picks one (null for all).
 */
export function useAccounts() {
  const { data } = useMailboxes();
  const selected = useSyncExternalStore(selectedAccounts.subscribe, selectedAccounts.get);
  return useMemo(() => {
    const accounts = data ?? [];
    return {
      accounts,
      shown: shownAccounts(accounts, selected),
      filter: accountFilter(accounts, selected),
      selectedId: selectedAccountId(accounts, selected),
      select: (id: string | null) => selectAccount(accounts, id),
    };
  }, [data, selected]);
}

/** Unread counts of the accounts shown. */
export function useShownCounts() {
  const { filter } = useAccounts();
  const counts = useCounts().data?.counts ?? [];
  return filter ? counts.filter((count) => filter.includes(count.mailboxId)) : counts;
}
