import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { ReloadAction } from "@/components/inbox/list-header-actions";
import { SearchButton } from "@/components/search/search-trigger";
import { useSidebar } from "@/components/ui/sidebar";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { desktop } from "@/lib/desktop.ts";
import { SHELL_VARS } from "./module-rail";
import { WorkspaceSwitcher } from "./module-switcher";
import { NavArrows } from "./nav-arrows";
import { NotificationsButton } from "./notifications";
import { useWindowControls } from "./window-controls";

/**
 * The window's top row, on the grey material across its whole width (not on a phone): past the
 * traffic lights, the workspace switcher (also the module switcher; settings' nav has its own),
 * then back and forward in the desktop app; at the far end search, reload and Notifications,
 * which open as a drawer (and on Windows, room for the window controls past them).
 */
export function TitleBar() {
  const { isMobile } = useSidebar();
  const controls = useWindowControls();
  const settings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  if (isMobile) return null;
  return (
    <div
      className={cn(
        "fixed inset-x-0 top-0 z-35 flex h-bar items-center gap-0.5 bg-shell",
        SHELL_VARS,
        controls ? "pe-36.5" : "pe-2",
        desktop.platform === "mac" ? "ps-[88px]" : "ps-2.5",
      )}
    >
      {!settings && (
        <span className="flex min-w-0">
          <WorkspaceSwitcher chevron />
        </span>
      )}
      {desktop.isDesktop && <NavArrows />}
      <span className="ms-auto flex items-center gap-0.5">
        <SearchButton />
        <ReloadAction />
        <NotificationsButton />
      </span>
    </div>
  );
}
