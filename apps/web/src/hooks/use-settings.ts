import { useLocation, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { useWorkspaceSlug } from "./use-workspaces.ts";

const SETTINGS_PAGES = ["account", "general", "people", "inboxes", "billing"] as const;

export type SettingsPageId = (typeof SETTINGS_PAGES)[number];

const LEGACY_PAGES: Partial<Record<string, SettingsPageId>> = {
  profile: "account",
  security: "account",
  notifications: "account",
  forwarding: "account",
  accounts: "inboxes",
  shared: "inboxes",
};

export function isSettingsPage(page: string): page is SettingsPageId {
  return (SETTINGS_PAGES as readonly string[]).includes(page);
}

/** Maps a current or merged legacy settings slug to its active page id. */
export function resolveSettingsPage(page: string) {
  return (
    isSettingsPage(page) ? page : (LEGACY_PAGES[page] ?? null)
  ) satisfies SettingsPageId | null;
}

/** `/<workspace>/settings/…`. */
export const isSettingsPath = (pathname: string) => pathname.split("/")[2] === "settings";

let lastPage: SettingsPageId = "account";
let appHref = "/";

export function rememberSettingsPage(page: SettingsPageId) {
  lastPage = page;
}

export function lastSettingsPage() {
  return lastPage;
}

/** Called by the shell on every move outside settings. */
export function rememberAppHref(href: string) {
  appHref = href;
}

export function settingsBackHref() {
  return appHref;
}

/** `open(page)` opens settings on `page`, or on the page it showed last. */
export function useOpenSettings() {
  const router = useRouter();
  const workspace = useWorkspaceSlug();
  return useCallback(
    (page?: SettingsPageId) =>
      void router.navigate({
        to: "/$workspace/settings/$page",
        params: { workspace, page: page ?? lastPage },
      }),
    [router, workspace],
  );
}

/** ⌘.: opens settings, or leaves it for where the app was. */
export function useToggleSettings() {
  const router = useRouter();
  const open = useOpenSettings();
  const pathname = useLocation({ select: (location) => location.pathname });
  return useCallback(() => {
    if (isSettingsPath(pathname)) void router.history.push(appHref);
    else open();
  }, [pathname, router, open]);
}
