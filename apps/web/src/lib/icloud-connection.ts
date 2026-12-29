import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";

/** `{ available, accounts: [{ mailboxId, address, status }] }`. */
export const icloudAccountsQuery = () =>
  queryOptions({
    queryKey: keys.icloudAccounts(),
    queryFn: ({ signal }) => call(api.connect.icloud.$get(undefined, { init: { signal } })),
    refetchInterval: (query) => (query.state.data?.accounts.length ? 60_000 : false),
  });

/**
 * Refetches what connecting or disconnecting changed: every mail query, setup and the switcher.
 */
export const refreshAfterIcloud = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: keys.mail() }),
    client.invalidateQueries({ queryKey: keys.onboarding() }),
    client.invalidateQueries({ queryKey: keys.workspaces() }),
  ]);

/** `mutate({ email, appPassword })`: verifies the app-specific password and connects iCloud Mail. */
export const connectIcloudMutation = (client: QueryClient) =>
  mutationOptions({
    meta: { handlesError: true },
    mutationFn: (input: { email: string; appPassword: string; loginEmail?: string }) =>
      call(api.connect.icloud.$post({ json: input })),
    onSuccess: () => refreshAfterIcloud(client),
  });

/** `mutate(mailboxId)`: no longer synced, the inbox removed. */
export const disconnectIcloudMutation = (client: QueryClient) =>
  mutationOptions({
    meta: { handlesError: true },
    mutationFn: (mailboxId: string) =>
      call(api.connect.icloud[":mailboxId"].$delete({ param: { mailboxId } })),
    onSettled: () => refreshAfterIcloud(client),
  });
