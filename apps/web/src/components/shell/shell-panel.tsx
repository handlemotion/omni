import { createContext, use, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useSidebar } from "@/components/ui/sidebar";

const SlotContext = createContext<{
  slot: HTMLElement | null;
  setSlot: (slot: HTMLElement | null) => void;
} | null>(null);

/** Holds the place a page's right panel moves to: mount once around the shell. */
export function ShellPanelProvider({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return <SlotContext value={{ slot, setSlot }}>{children}</SlotContext>;
}

/**
 * Where right panels land: beside the page's white card, on the window's material, as the
 * sidebar is. Place it after the card; empty, it takes no room.
 */
export function ShellPanelSlot() {
  const context = use(SlotContext);
  return <div ref={context?.setSlot} className="hidden shrink-0 empty:hidden md:flex" />;
}

const WIDE = "(min-width: 1024px)";
const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches);

/**
 * A page's right panel (an event, a record's details): outside the page's card, on the material,
 * past the phone breakpoint (`wide`: past `lg`, for a panel that stacks under the page below it);
 * in place on a phone or outside the shell.
 */
export function ShellPanel({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  const context = use(SlotContext);
  const { isMobile } = useSidebar();
  const isWide = useWide();
  if (!context || isMobile || (wide && !isWide)) return children;
  if (!context.slot) return null;
  return createPortal(children, context.slot);
}
