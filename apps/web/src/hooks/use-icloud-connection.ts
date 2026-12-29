import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  connectIcloudMutation,
  disconnectIcloudMutation,
  icloudAccountsQuery,
} from "../lib/icloud-connection.ts";

/** `{ available, accounts }`: can this install connect iCloud, and what you connected. */
export function useIcloudAccounts() {
  return useQuery(icloudAccountsQuery());
}

/** `mutate({ email, appPassword })` connects or reconnects an iCloud Mail inbox. */
export function useConnectIcloud() {
  return useMutation(connectIcloudMutation(useQueryClient()));
}

/** `mutate(mailboxId)` disconnects one of your iCloud accounts (inbox removed). */
export function useDisconnectIcloud() {
  return useMutation(disconnectIcloudMutation(useQueryClient()));
}
