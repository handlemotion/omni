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
  const check = () => {
    const mine = ++latest;
    void Network.getNetworkStateAsync().then(
      (state) => {
        if (mine === latest) setOnline(state.isConnected !== false);
        return undefined;
      },
      () => undefined,
    );
  };
  const netSub = Network.addNetworkStateListener(check);
  const appSub = AppState.addEventListener("change", (state) => {
    if (state === "active") check();
  });
  return () => {
    latest += 1;
    netSub.remove();
    appSub.remove();
  };
});

/**
 * The app's cache. Reads always run and complete their bounded retries regardless of the phone's
 * network monitor, since iOS can wrongly report offline and pausing retries leaves a conversation
 * stuck on grey placeholders forever; if truly offline, they fail cleanly to the retry button.
 * Mutations keep `offlineFirst` so actions taken offline resume once connectivity returns (or any
 * request answers). The listener re-reads the monitor on each change and on foreground resume.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: "offlineFirst" },
    queries: {
      networkMode: "always",
      staleTime: 30_000,
      retry: (count, error) => !isAuthError(error) && count < 2,
    },
  },
});
