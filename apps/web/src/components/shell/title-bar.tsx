import { cn } from "cn";
import { IconSearch, IconSidebar } from "@/components/icons/sidebar";
import { openSearch } from "@/components/search/command-menu";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";
import { railPeek } from "./module-rail";
import { WorkspaceSwitcher } from "./module-switcher";
import { NavArrows } from "./nav-arrows";

/**
 * The window's top row, on its material over the sidebar (not on a phone): the workspace switcher
 * past the traffic lights, then the sidebar toggle (resting on it while the sidebar is closed
 * previews the nav) and back and forward. Open, it spans the sidebar; the page's card beside it
 * runs to the window's top.
 */
export function TitleBar() {
  const { isMobile, open, toggleSidebar } = useSidebar();
  if (isMobile) return null;
  const menu = contextMenuProps((target) =>
    target.closest("button, a, [role=group]")
      ? null
      : [
          {
            icon: IconSidebar,
            label: open ? "Close sidebar" : "Open sidebar",
            onAction: toggleSidebar,
          },
          { icon: IconSearch, label: "Search", onAction: () => openSearch() },
        ],
  );
  return (
    <div
      {...menu}
      className={cn(
        "fixed start-0 top-0 z-35 flex h-12 items-center gap-0.5 pe-2",
        "**:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!",
        open && "w-(--sidebar-width)",
        desktop.platform === "mac" ? "ps-[88px]" : "ps-[13.5px]",
      )}
    >
      <WorkspaceSwitcher chevron />
      <span
        className={cn("flex", open && "ms-auto")}
        onPointerEnter={open ? undefined : railPeek.enter}
        onPointerLeave={open ? undefined : railPeek.leave}
      >
        <SidebarTrigger
          intent="ghost"
          size="sq-sm"
          aria-label={open ? "Close sidebar" : "Open sidebar"}
        >
          <IconSidebar />
        </SidebarTrigger>
      </span>
      <NavArrows />
    </div>
  );
}
