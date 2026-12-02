import { createContext, use, useState, type ReactNode } from "react";
import { ResizeGrip, useStoredWidth } from "@/components/ui/resize-grip";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";

const SIDEBAR_WIDTH = 260;
const SIDEBAR_MIN = 200;
const SIDEBAR_MAX = 420;

const WidthContext = createContext<
  (ReturnType<typeof useStoredWidth> & { setResizing: (resizing: boolean) => void }) | null
>(null);

/**
 * The sidebar provider, always open past a phone, with a width the person can drag, remembered in
 * this browser. The grip sits on the sidebar's edge, between it and the page (`SidebarResizeGrip`).
 */
export function ResizableSidebarProvider({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const sidebar = useStoredWidth("omni:sidebar-width", SIDEBAR_WIDTH, SIDEBAR_MIN, SIDEBAR_MAX);
  const [resizing, setResizing] = useState(false);
  return (
    <SidebarProvider
      isOpen
      style={
        {
          "--sidebar-width": `${sidebar.width}px`,
        } as React.CSSProperties
      }
      className={`${className ?? ""} ${resizing ? "cursor-ew-resize select-none" : ""}`}
    >
      <WidthContext value={{ ...sidebar, setResizing }}>{children}</WidthContext>
    </SidebarProvider>
  );
}

/**
 * The sidebar's resize grip: place it between the sidebar and the page. It takes no room; its pill
 * shows on the sidebar's side of the edge, as every other column's grip does.
 */
export function SidebarResizeGrip() {
  const sidebar = use(WidthContext);
  const { isMobile } = useSidebar();
  if (!sidebar || isMobile) return null;
  return (
    <div className="relative z-20 w-0 shrink-0">
      <ResizeGrip
        label="Resize sidebar"
        width={() => sidebar.width}
        onResize={sidebar.set}
        onReset={sidebar.reset}
        onResizingChange={sidebar.setResizing}
      />
    </div>
  );
}
