import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { desktop } from "../lib/desktop.ts";
import {
  disconnectMicrosoftMutation,
  microsoftAccountsQuery,
  readMicrosoftOutcome,
  refreshAfterMicrosoft,
  startMicrosoftConnect,
  type MicrosoftOutcome,
  type MicrosoftReturn,
} from "../lib/microsoft-connection.ts";

/** `{ available, accounts }`: can this install connect Outlook, and what you connected. */
export function useMicrosoftAccounts() {
  return useQuery(microsoftAccountsQuery());
}

/**
 * `mutate(hint?)` leaves for Microsoft's consent screen (on the `hint` account, if given) and
 * comes back to `from`. Stays pending until the page is gone, so the button shows it is on its
 * way. In the desktop app the consent opens in the browser and this page stays.
 */
export function useConnectMicrosoft(from: MicrosoftReturn) {
  return useMutation({
    mutationFn: async (hint?: string) => {
      await startMicrosoftConnect(from, hint);
      if (!desktop.isDesktop) await new Promise<never>(() => {});
    },
  });
}

/** `mutate(mailboxId)` disconnects one of your Outlook accounts (inbox removed). */
export function useDisconnectMicrosoft() {
  return useMutation(disconnectMicrosoftMutation(useQueryClient()));
}

/**
 * Microsoft's way back, read once from the address bar on this load: the outcome (null on any
 * other load). The `?microsoft=` parameters are cleared and the lists refetched.
 */
export const useMicrosoftReturn: () => MicrosoftOutcome | null = () => {
  const client = useQueryClient();
  const router = useRouter();
  const [outcome] = useState(() => readMicrosoftOutcome(window.location.search));
  useEffect(() => {
    if (!outcome) return;
    void refreshAfterMicrosoft(client);
    router.history.replace(window.location.pathname);
  }, [outcome, client, router]);
  return outcome;
};
