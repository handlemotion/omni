import { cn } from "cn";
import { IconSearch, IconSidebar } from "@/components/icons/sidebar";
import { openSearch } from "@/components/search/command-menu";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";
import { railPeek } from "./module-rail";
import { WorkspaceSwitcher } from "./module-switcher";
import { NavArrows } from "./nav-arrows";
import { NotificationsButton } from "./notifications";
import { SettingsButton } from "./module-rail";
import { SearchButton } from "@/components/search/search-trigger";
import { useWindowControls } from "./window-controls";

/**
 * The window's top row, on its material over the sidebar (not on a phone): the workspace switcher
 * past the traffic lights, then the sidebar toggle (resting on it while the sidebar is closed
 * previews the whole sidebar) and back and forward. Open, it spans the sidebar and the page's card
 * beside it runs to the window's top; closed, it spans the window above the card, with search,
 * notifications and settings at its end.
 */
export function TitleBar() {
  const { isMobile, open, toggleSidebar } = useSidebar();
  const controls = useWindowControls();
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
        open ? "w-(--sidebar-width)" : `end-0 ${controls ? "pe-36.5" : "pe-2.5"}`,
        desktop.platform === "mac" ? "ps-[88px]" : "ps-2",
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
      {!open && (
        <span className="ms-auto flex items-center gap-1">
          <SearchButton />
          <NotificationsButton />
          <SettingsButton />
        </span>
      )}
    </div>
  );
}
