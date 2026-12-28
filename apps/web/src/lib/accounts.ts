import type { QueryClient } from "@tanstack/react-query";
import { mailboxesQuery, threadsQuery } from "./mail-queries.ts";
import { storedIds } from "./stored-preference.ts";
import type { ThreadFilter } from "./types.ts";

/**
 * The single email account picked for each workspace's mail lists. Empty (for a workspace's ids)
 * means all accounts show. Ids are unique across workspaces, so one list serves them all.
 */
export const selectedAccounts = storedIds("omni:selected-accounts");

interface Account {
  id: string;
}

/** The selected account id in `accounts`, or null while all accounts show. */
export function selectedAccountId(accounts: readonly Account[], selected: readonly string[]) {
  if (accounts.length <= 1) return null;
  const known = new Set(selected);
  return accounts.find((account) => known.has(account.id))?.id ?? null;
}

/** The accounts whose mail shows: the selected one, or all of them. */
export function shownAccounts<T extends Account>(
  accounts: readonly T[],
  selected: readonly string[],
) {
  const id = selectedAccountId(accounts, selected);
  return id ? accounts.filter((account) => account.id === id) : [...accounts];
}

/** The shown accounts as a list's `mailboxes` filter; undefined while all accounts show. */
export function accountFilter(accounts: readonly Account[], selected: readonly string[]) {
  const id = selectedAccountId(accounts, selected);
  return id ? [id] : undefined;
}

/** Selects a single account in `accounts`, or null for all accounts. */
export function selectAccount(accounts: readonly Account[], id: string | null) {
  const known = new Set(accounts.map((account) => account.id));
  const rest = selectedAccounts.get().filter((existing) => !known.has(existing));
  selectedAccounts.set(id && known.has(id) ? [...rest, id] : rest);
}

/** Starts a list's first page for a route's loader, from the accounts shown. */
export function prefetchThreads(client: QueryClient, filter: ThreadFilter) {
  const accounts = client.getQueryData(mailboxesQuery().queryKey)?.mailboxes;
  if (!accounts && selectedAccounts.get().length) return;
  const mailboxes = accountFilter(accounts ?? [], selectedAccounts.get());
  void client.prefetchInfiniteQuery(threadsQuery({ ...filter, mailboxes }));
}
