import {
  createContext,
  use,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useSidebar } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";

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

const InPanel = createContext(false);

/** True inside a right panel that sits on the material: its content goes on white islands. */
export const useInShellPanel = () => use(InPanel);

/**
 * A white island on the material, for a right panel's content (an email, an event's details), as
 * the page's card is.
 */
export const PANEL_ISLAND = "rounded-xl border border-card-edge bg-background";

/**
 * How far down a right panel starts, so its 44px header shares the top row's line: 2px in the
 * desktop app (the tabs' row, 24px down); in a browser, with no tabs, 7px, centring it on the
 * page's header in the card (6px down, past its 1px edge), level with the page's title.
 */
export const PANEL_TOP = desktop.isDesktop ? "md:pt-0.5" : "md:pt-[7px]";

/** Below a right panel's header, the same gap as `PANEL_TOP` above it, so its buttons sit centred. */
export const PANEL_BAR_GAP = desktop.isDesktop ? "md:mb-0.5" : "md:mb-[7px]";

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
  return createPortal(<InPanel value>{children}</InPanel>, context.slot);
}

interface PaneProps {
  /** The pane's width in pixels; none to size itself. */
  width?: number | undefined;
  /** Its classes when it stays in place: on a phone, full screen, or outside the shell. */
  inPlace: string;
  /** False keeps it in place (full screen, a shared link's page). */
  shell?: boolean;
  /** Content on one white island; false when the pane lays out its own islands. */
  island?: boolean;
  /** Its resize grip, given the classes that put it in the gap beside the page's card. */
  grip?: ((className?: string) => ReactNode) | undefined;
  onKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}

/**
 * A pane that opens on the right of a page (a thread, a file, comments, attachments): on the
 * material beside the page's card, its content on a white island and its grip in the gap between
 * them (`ShellPanel`); in place when `shell` is false or on a phone.
 */
export function ShellPane({ shell = true, ...props }: PaneProps) {
  const box = <PaneBox {...props} />;
  return shell ? <ShellPanel>{box}</ShellPanel> : box;
}

function PaneBox({ island = true, ...props }: Omit<PaneProps, "shell">) {
  const inPanel = useInShellPanel();
  const style = props.width === undefined ? undefined : { width: props.width };
  if (!inPanel) {
    return (
      <div style={style} className={props.inPlace} onKeyDown={props.onKeyDown}>
        {props.grip?.()}
        {props.children}
      </div>
    );
  }
  return (
    <div
      style={style}
      onKeyDown={props.onKeyDown}
      className={`relative flex h-svh min-w-0 shrink-0 pe-1.5 pb-1.5 ${PANEL_TOP} **:[--btn-overlay:var(--color-shell-hover)]!`}
    >
      {props.grip?.("-left-[11px]")}
      {island ? (
        <div className={`flex min-w-0 flex-1 overflow-hidden ${PANEL_ISLAND}`}>
          {props.children}
        </div>
      ) : (
        props.children
      )}
    </div>
  );
}
