import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";

/** What a drawer shows, handed from the component that opens it to the route that draws it. */
export interface Sheet {
  title: string;
  children: ReactNode;
  /** The heights it stops at, as shares of the screen: floating first, then full. */
  detents: number[];
  onClose: () => void;
  onClosed?: () => void;
}

const sheets = new Map<string, Sheet>();
const closers = new Map<string, () => void>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const sheetOf = (id: string | undefined) => (id ? sheets.get(id) : undefined);

export function publishSheet(id: string, sheet: Sheet) {
  sheets.set(id, sheet);
  for (const listener of listeners) listener();
}

export const useSheetOf = (id: string) => useSyncExternalStore(subscribe, () => sheets.get(id));

/** The drawer's route is up: `close` takes it down. Returns what to call once it has gone. */
export function sheetShown(id: string, close: () => void) {
  closers.set(id, close);
  return () => {
    closers.delete(id);
    const gone = sheets.get(id);
    sheets.delete(id);
    return gone;
  };
}

/** Takes the drawer down; one whose route is not up yet finds nothing to show, and leaves. */
export function closeSheet(id: string) {
  const close = closers.get(id);
  if (close) close();
  else sheets.delete(id);
}
