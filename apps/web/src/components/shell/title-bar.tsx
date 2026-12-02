import { cn } from "cn";
import { IconSearch, IconSidebar } from "@/components/icons/sidebar";
import { openSearch } from "@/components/search/command-menu";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";
import { WorkspaceSwitcher } from "./module-switcher";
import { NavArrows } from "./nav-arrows";

/**
 * The open sidebar's top row, on the window's material (not on a phone): the workspace switcher
 * past the traffic lights, then the sidebar toggle and back and forward. The page's card beside it
 * runs to the window's top. Closed, the sidebar's column holds them instead (`RailSidebar`).
 */
export function TitleBar() {
  const { isMobile, open, toggleSidebar } = useSidebar();
  if (isMobile || !open) return null;
  const menu = contextMenuProps((target) =>
    target.closest("button, a, [role=group]")
      ? null
      : [
          {
            icon: IconSidebar,
            label: "Close sidebar",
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
        "w-(--sidebar-width)",
        desktop.platform === "mac" ? "ps-[88px]" : "ps-2",
      )}
    >
      <WorkspaceSwitcher chevron />
      <span className="ms-auto flex">
        <SidebarTrigger intent="ghost" size="sq-sm" aria-label="Close sidebar">
          <IconSidebar />
        </SidebarTrigger>
      </span>
      <NavArrows />
    </div>
  );
}
