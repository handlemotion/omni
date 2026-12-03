import { useSyncExternalStore } from "react";

const darkQuery =
  typeof matchMedia === "undefined" ? undefined : matchMedia("(prefers-color-scheme: dark)");

/** True while the dark theme shows, for what styles.css can't reach (a highlighter, Stripe). */
export function prefersDark() {
  return darkQuery?.matches ?? false;
}

function subscribe(listener: () => void) {
  darkQuery?.addEventListener("change", listener);
  return () => darkQuery?.removeEventListener("change", listener);
}

/** `prefersDark` as state: re-renders when the system's appearance changes. */
export function useDarkScheme() {
  return useSyncExternalStore(subscribe, prefersDark, () => false);
}
