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
 * Where right panels land: beside the page, joined to it by a hairline. Place it after the page;
 * empty, it takes no room.
 */
export function ShellPanelSlot() {
  const context = use(SlotContext);
  return (
    <div ref={context?.setSlot} className="hidden shrink-0 empty:hidden md:flex md:border-t" />
  );
}

const InPanel = createContext(false);

/** True inside a right panel beside the page, joined to it by a hairline. */
export const useInShellPanel = () => use(InPanel);

/**
 * A right panel's header (an open email's, a file's, an event's): the opaque grey bar surface
 * (`bg-bar`, never transparent under `data-translucent`) with a hairline under it. A page's own
 * title row is plain, with no line.
 */
export const BAR = "border-b bg-bar";

const WIDE = "(min-width: 1024px)";
const subscribeWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
const useWide = () => useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches);

/**
 * A page's right panel (an event, a record's details): beside the page in the shell,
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
  /** Its resize grip, on the hairline between the pane and the page. */
  grip?: ((className?: string) => ReactNode) | undefined;
  onKeyDown?: (event: KeyboardEvent) => void;
  children: ReactNode;
}

/**
 * A pane that opens on the right of a page (a thread, a file, comments, attachments): beside the
 * page, joined to it by a hairline that is also its grip (`ShellPanel`); in place when `shell`
 * is false or on a phone.
 */
export function ShellPane({ shell = true, ...props }: PaneProps) {
  const box = <PaneBox {...props} />;
  return shell ? <ShellPanel>{box}</ShellPanel> : box;
}

function PaneBox(props: Omit<PaneProps, "shell">) {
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
      className="relative flex h-[var(--shell-height,100svh)] min-w-0 shrink-0 border-s bg-background"
    >
      {props.grip?.()}
      <div className="flex min-w-0 flex-1 overflow-hidden">{props.children}</div>
    </div>
  );
}
