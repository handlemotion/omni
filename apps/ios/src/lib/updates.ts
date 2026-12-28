import * as Updates from "expo-updates";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";

const CHECK_INTERVAL_MS = 5 * 60_000;

/**
 * Checks for an over-the-air update when the app returns to the foreground (throttled) and
 * downloads it silently for the next cold launch, so long-lived background sessions still pick
 * up fixes without waiting for two cold launches.
 */
export function useFetchUpdatesOnForeground() {
  useEffect(() => {
    if (Platform.OS === "web" || __DEV__ || !Updates.isEnabled) return;
    let lastChecked = Date.now();
    let checking = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" || checking) return;
      const now = Date.now();
      if (now - lastChecked < CHECK_INTERVAL_MS) return;
      lastChecked = now;
      checking = true;
      void Updates.checkForUpdateAsync()
        .then((result) => (result.isAvailable ? Updates.fetchUpdateAsync() : undefined))
        .catch(() => undefined)
        .finally(() => {
          checking = false;
        });
    });
    return () => subscription.remove();
  }, []);
}
