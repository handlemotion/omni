import type { Editor } from "@tiptap/core";
import { useSyncExternalStore } from "react";

let open: { nodeId: string; editor: Editor } | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Shows `editor` as page `nodeId`'s, so the shell around the card (the sidebar's contents and
 * tasks, the Insert panel) reads and changes the same document. Answers how to take it back.
 */
export function showOpenEditor(nodeId: string, editor: Editor) {
  open = { nodeId, editor };
  for (const listener of listeners) listener();
  return () => {
    if (open?.editor !== editor) return;
    open = null;
    for (const listener of listeners) listener();
  };
}

/** The editor of page `nodeId` while it is on screen; null before it is up or for another page. */
export function useOpenEditor(nodeId: string | undefined) {
  const now = useSyncExternalStore(subscribe, () => open);
  return now && now.nodeId === nodeId ? now.editor : null;
}
