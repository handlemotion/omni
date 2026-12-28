import { router } from "expo-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { closeSheet, publishSheet } from "@/lib/sheets.ts";

const FLOAT_THEN_FILL = [0.58, 0.92];

/**
 * A sheet's open state, and `pick(then)` for its rows: close it and run `then` once it has gone
 * (`onClosed`). A row that navigates or presents another view controller (a picker, a prompt)
 * while the drawer is still up or on its way out makes UIKit and the native stack disagree with
 * React about what is on screen.
 */
export function useSheet() {
  const [isOpen, setOpen] = useState(false);
  const after = useRef<(() => void) | null>(null);
  return {
    isOpen,
    open: () => setOpen(true),
    close: () => setOpen(false),
    pick: (then: () => void) => {
      after.current = then;
      setOpen(false);
    },
    onClosed: () => {
      const then = after.current;
      after.current = null;
      then?.();
    },
  };
}

/**
 * A native drawer of rows, as Dorks' model picker: it opens floating over the page and fills the
 * screen when pulled up. It is a route of Mail's stack (`/mail/sheet`), so its children are drawn
 * there: they reach the app's providers, not the ones around this component.
 */
export function BottomSheet({
  isOpen,
  onClose,
  onClosed,
  title,
  detents = FLOAT_THEN_FILL,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  /** Once the drawer has gone: where to open what a row picked, so it is not under it. */
  onClosed?: () => void;
  title: string;
  /** The heights it stops at, as shares of the screen. */
  detents?: number[];
  children: ReactNode;
}) {
  const id = useId();
  useEffect(() => {
    if (isOpen) publishSheet(id, { title, children, detents, onClose, onClosed });
  });
  useEffect(() => {
    if (!isOpen) return;
    router.push({ pathname: "/mail/sheet", params: { id } });
    return () => closeSheet(id);
  }, [isOpen, id]);
  return null;
}
