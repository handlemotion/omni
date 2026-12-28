import { isAuthError } from "@omni/client";
import { QueryClient, focusManager, onlineManager } from "@tanstack/react-query";
import * as Network from "expo-network";
import { AppState } from "react-native";

focusManager.setEventListener((handleFocus) => {
  const subscription = AppState.addEventListener("change", (state) => {
    handleFocus(state === "active");
  });
  return () => subscription.remove();
});

onlineManager.setEventListener((setOnline) => {
  let latest = 0;
  const subscription = Network.addNetworkStateListener(() => {
    const mine = ++latest;
    void Network.getNetworkStateAsync().then(
      (state) => {
        if (mine === latest) setOnline(state.isConnected !== false);
      },
      () => undefined,
    );
  });
  return () => {
    latest += 1;
    subscription.remove();
  };
});

/**
 * The app's cache. Every call is tried once even when the phone says it is offline, since iOS can
 * say so wrongly and a call held back shows as a page that never loads; only its retries wait for
 * the network. The listener asks for the state again on each change, as changes can arrive out of
 * order.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: "offlineFirst" },
    queries: {
      networkMode: "offlineFirst",
      staleTime: 30_000,
      retry: (count, error) => !isAuthError(error) && count < 2,
    },
  },
});
