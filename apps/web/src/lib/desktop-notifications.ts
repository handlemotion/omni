import { useSyncExternalStore } from "react";
import { currentWorkspaceId } from "./current-workspace.ts";
import { desktop } from "./desktop.ts";

const STORAGE_KEY = "omni.desktop-notifications";

/** `unsupported`: no Notification API. `blocked`: the browser denied it. Else on or off here. */
type DesktopNotificationState = "unsupported" | "blocked" | "on" | "off";

let known: DesktopNotificationState | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  known = null;
  for (const notify of listeners) notify();
};

function readEnabled() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    return false;
  }
}

const readState: () => DesktopNotificationState = () => {
  if (typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && readEnabled() ? "on" : "off";
};

const currentState = () => (known ??= readState());

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) emit();
  });
  void navigator.permissions
    ?.query({ name: "notifications" })
    .then((status) => status.addEventListener("change", emit))
    .catch(() => {});
}

export function useDesktopNotificationState() {
  return useSyncExternalStore((notify) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  }, currentState) satisfies DesktopNotificationState;
}

/** Turns them on (asking the browser first) or off for this device. Resolves the new state. */
export const setDesktopNotifications: (on: boolean) => Promise<DesktopNotificationState> = async (
  on,
) => {
  if (typeof Notification === "undefined") return "unsupported";
  if (on && Notification.permission === "default") await Notification.requestPermission();
  try {
    if (on && Notification.permission === "granted") localStorage.setItem(STORAGE_KEY, "on");
    else localStorage.removeItem(STORAGE_KEY);
  } catch {}
  emit();
  return currentState();
};

/** Notifications are on for this device. */
export const desktopNotificationsOn = () => currentState() === "on";

const inBackground = () =>
  desktop.isDesktop ? !document.hasFocus() : document.visibilityState !== "visible";

/**
 * Whether news from workspace `orgId` should be shown now: notifications are on here, and Wok
 * is in the background or on screen in another workspace (nothing on screen shows it then).
 */
export const shouldShow = (orgId: string) =>
  currentState() === "on" && (inBackground() || orgId !== currentWorkspaceId());

const recentThreads = new Map<string, number>();
const SAME_NEWS_MS = 30_000;

/** True the first time `threadId` is claimed within `SAME_NEWS_MS`. */
export function claimThread(threadId: string, now = Date.now()) {
  for (const [id, at] of recentThreads) if (now - at > SAME_NEWS_MS) recentThreads.delete(id);
  if (recentThreads.has(threadId)) return false;
  recentThreads.set(threadId, now);
  return true;
}

/**
 * Shows one system notification. In the desktop app it is the notification plugin's, whose
 * clicks the shell reports; in a browser, the Notification API's. `tag` keeps two tabs showing
 * the same news to one notification. A click brings Wok forward and runs `open`.
 */
export function showNotification(
  notice: { tag: string; title: string; body: string },
  open: () => void,
) {
  if (desktop.isDesktop) return desktop.notify(notice, open);
  const shown = new Notification(notice.title, { body: notice.body, tag: notice.tag });
  shown.addEventListener("click", () => {
    window.focus();
    open();
    shown.close();
  });
}
