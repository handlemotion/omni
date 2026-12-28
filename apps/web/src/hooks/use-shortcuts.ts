import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  createMatcher,
  eventKey,
  placeOf,
  shortcutPlace,
  type ShortcutId,
} from "../lib/shortcuts.ts";

const handlers = new Map<ShortcutId, (() => void)[]>();
const subscribers = new Set<() => void>();
let available: ReadonlySet<ShortcutId> = new Set();

function changed() {
  available = new Set([...handlers].filter(([, list]) => list.length).map(([id]) => id));
  for (const notify of subscribers) notify();
}

/**
 * Binds `run` to shortcut `id` while the component is mounted and `enabled`, and only while the
 * app is in the shortcut's place (`SHORTCUTS[id].place`): a shell-wide binding of a Mail key does
 * nothing in settings, and neither the ⌘K menu nor `?` offers it there.
 */
export function useShortcut(id: ShortcutId, run: () => void, enabled = true) {
  const place = shortcutPlace(id);
  const here = useLocation({ select: (location) => placeOf(location.pathname) });
  const on = enabled && (!place || place === here);
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (!on) return;
    const handler = () => latest.current();
    handlers.set(id, [...(handlers.get(id) ?? []), handler]);
    changed();
    return () => {
      handlers.set(
        id,
        (handlers.get(id) ?? []).filter((h) => h !== handler),
      );
      changed();
    };
  }, [id, on]);
}

/** Runs the shortcut's current handler. False when nothing on screen handles it. */
export function runShortcut(id: ShortcutId) {
  const handler = handlers.get(id)?.at(-1);
  handler?.();
  return !!handler;
}

/** The shortcuts something on screen handles right now (the ⌘K menu offers only these). */
export function useAvailableShortcuts() {
  return useSyncExternalStore(
    (notify) => {
      subscribers.add(notify);
      return () => subscribers.delete(notify);
    },
    () => available,
  ) satisfies ReadonlySet<ShortcutId>;
}

export const EDITABLE = "input, textarea, select, [contenteditable]:not([contenteditable=false])";
export const OWN_KEYS =
  "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [role=combobox]";
const ARROW_KEYS =
  "[role=grid], [role=tablist], [role=radiogroup], [role=slider], [role=tree], [role=spinbutton]";

function leavesKeyToWidget(key: string, target: Element | null) {
  if (!key.startsWith("Mod+") && (target?.closest(EDITABLE) || target?.closest(OWN_KEYS))) {
    return true;
  }
  const focused = target && target !== document.body && target !== document.documentElement;
  if (focused && key === "Enter") return true;
  return (key === "ArrowDown" || key === "ArrowUp") && !!target?.closest(ARROW_KEYS);
}

/**
 * The one document key listener. Plain keys never fire while typing in a field or inside a
 * dialog or menu (⌘ chords do), and it leaves alone any key a focused widget already handled (`defaultPrevented`):
 * Enter on any focused control, and arrows inside grids, tabs, sliders and similar widgets.
 */
export function useShortcutListener() {
  useEffect(() => {
    const match = createMatcher();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const key = eventKey(event);
      if (!key) return;
      const target = event.target instanceof Element ? event.target : null;
      if (leavesKeyToWidget(key, target)) return;
      const ids = match(key);
      if (ids === "pending") event.preventDefault();
      else if (ids?.some((id) => runShortcut(id))) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}

let message = "";
const listeners = new Set<() => void>();

export function announce(text: string) {
  message = "";
  for (const notify of listeners) notify();
  queueMicrotask(() => {
    message = text;
    for (const notify of listeners) notify();
  });
}

export function useAnnouncement() {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => message,
  );
}
