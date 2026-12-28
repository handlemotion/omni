import type { QueryClient } from "@tanstack/react-query";
import { mailboxesQuery, threadsQuery } from "./mail-queries.ts";
import { storedIds } from "./stored-preference.ts";
import type { ThreadFilter } from "./types.ts";

/**
 * The accounts this browser leaves out of every mail list. What is hidden is kept, not what is
 * shown, so an account connected later shows without being picked. Ids are unique across
 * workspaces, so one list serves them all.
 */
export const hiddenAccounts = storedIds("omni:hidden-accounts");

interface Account {
  id: string;
}

/** The accounts whose mail shows: all of them once every one would be hidden. */
export function shownAccounts<T extends Account>(accounts: readonly T[], hidden: string[]) {
  const shown = accounts.filter((account) => !hidden.includes(account.id));
  return shown.length ? shown : [...accounts];
}

/** The shown accounts as a list's `mailboxes` filter; undefined while none is hidden. */
export function accountFilter(accounts: readonly Account[], hidden: string[]) {
  const shown = shownAccounts(accounts, hidden);
  return shown.length === accounts.length ? undefined : shown.map((account) => account.id);
}

/** Shows exactly `ids` of `accounts`. The last one shown stays: a list of no account is empty. */
export function showAccounts(accounts: readonly Account[], ids: ReadonlySet<string>) {
  if (!accounts.some((account) => ids.has(account.id))) return;
  const known = new Set(accounts.map((account) => account.id));
  hiddenAccounts.set([
    ...hiddenAccounts.get().filter((id) => !known.has(id)),
    ...accounts.flatMap((account) => (ids.has(account.id) ? [] : [account.id])),
  ]);
}

/** Starts a list's first page for a route's loader, from the accounts shown. */
export function prefetchThreads(client: QueryClient, filter: ThreadFilter) {
  const accounts = client.getQueryData(mailboxesQuery().queryKey)?.mailboxes;
  if (!accounts && hiddenAccounts.get().length) return;
  const mailboxes = accountFilter(accounts ?? [], hiddenAccounts.get());
  void client.prefetchInfiniteQuery(threadsQuery({ ...filter, mailboxes }));
}
