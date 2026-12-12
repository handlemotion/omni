import { useSyncExternalStore } from "react";
import { desktop } from "./desktop.ts";

export type ThemeChoice = "system" | "light" | "dark";

/** Where the choice lives; index.html reads the same key before the page paints. */
export const THEME_KEY = "theme";

const darkQuery =
  typeof matchMedia === "undefined" ? undefined : matchMedia("(prefers-color-scheme: dark)");

const isChoice = (value: unknown): value is ThemeChoice =>
  value === "system" || value === "light" || value === "dark";

let unsaved: ThemeChoice = "system";

/** What this browser saved; with storage blocked, the choice made since this page loaded. */
export function savedTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return isChoice(saved) ? saved : "system";
  } catch {
    return unsaved;
  }
}

/** The scheme a choice shows now: "system" follows the OS. */
export const resolveTheme = (choice: ThemeChoice) =>
  choice === "system" ? (darkQuery?.matches ? "dark" : "light") : choice;

const listeners = new Set<() => void>();

function apply() {
  document.documentElement.dataset.theme = resolveTheme(savedTheme());
  for (const listener of listeners) listener();
}

/** Saves the choice and applies it at once, in every tab of this browser and the desktop shell. */
export function setTheme(choice: ThemeChoice) {
  unsaved = choice;
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // WARNING: storage is blocked; `unsaved` carries the choice until the page reloads.
  }
  apply();
  desktop.setTheme(choice === "system" ? null : choice);
}

/** Applies the saved choice and keeps it current: the OS changing (for "system"), another tab. */
export function startTheme() {
  apply();
  darkQuery?.addEventListener("change", apply);
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY || event.key === null) apply();
  });
  desktop.setTheme(savedTheme() === "system" ? null : (savedTheme() as "light" | "dark"));
}

/** True while the dark theme shows, for what styles.css can't reach (a highlighter, Stripe). */
export function prefersDark() {
  return typeof document !== "undefined" && document.documentElement.dataset.theme === "dark";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** `prefersDark` as state: re-renders when the theme changes, by choice or by the system. */
export function useDarkScheme() {
  return useSyncExternalStore(subscribe, prefersDark, () => false);
}

/** The saved choice as state. */
export function useThemeChoice() {
  return useSyncExternalStore(subscribe, savedTheme, () => "system" as const);
}
