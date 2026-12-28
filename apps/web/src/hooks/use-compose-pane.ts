import { useSyncExternalStore } from "react";
import type { ComposerFile, Draft } from "./use-compose.ts";

/** A sent message's content, handed back to a fresh composer when its send is undone. */
export interface NewMessageDraft {
  mailboxId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  html?: string;
  files: ComposerFile[];
}

/** What new mail opens with: an address and subject, an undone send, or a saved draft. */
export interface ComposeStart {
  mailboxId?: string | undefined;
  to?: string[] | undefined;
  subject?: string | undefined;
  restored?: NewMessageDraft | undefined;
  draft?: Draft | undefined;
}

export type ComposeSize = "open" | "minimized" | "expanded";

interface ComposeWindow {
  id: number;
  start: ComposeStart;
  size: ComposeSize;
  asked: number;
}

let current: ComposeWindow | undefined;
let last = 0;
let editing: (() => string | undefined) | undefined;
const listeners = new Set<() => void>();

function set(next: ComposeWindow | undefined) {
  current = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The new-mail window, floating over the app; undefined while there is none. */
export const useComposeWindow = () => useSyncExternalStore(subscribe, () => current);

/**
 * Opens new mail. Asked for with nothing to start from, or with the draft it already edits, an
 * open window comes back up as it is; else the message in it is kept as a draft and this one
 * takes its place.
 */
export function openCompose(start?: ComposeStart) {
  const same = !start || (start.draft && start.draft.id === editing?.());
  if (current && same) {
    set({
      ...current,
      size: current.size === "minimized" ? "open" : current.size,
      asked: current.asked + 1,
    });
    return;
  }
  set({ id: ++last, start: start ?? {}, size: "open", asked: 0 });
}

/** Opens an undone send again. False while another message is open: that one is kept. */
export function reopenCompose(restored: NewMessageDraft) {
  if (current) return false;
  openCompose({ restored });
  return true;
}

export function resizeCompose(size: ComposeSize) {
  if (current) set({ ...current, size });
}

/** Closes the window, or only the message `id` when one is named. */
export function closeCompose(id?: number) {
  if (current && (id === undefined || current.id === id)) set(undefined);
}

/** The open window tells which saved draft it edits. Returns the way to stop. */
export function editsDraft(currentId: () => string | undefined) {
  editing = currentId;
  return () => {
    if (editing === currentId) editing = undefined;
  };
}
