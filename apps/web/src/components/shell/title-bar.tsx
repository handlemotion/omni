import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { SearchButton } from "@/components/search/search-trigger";
import { useSidebar } from "@/components/ui/sidebar";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { desktop } from "@/lib/desktop.ts";
import { SHELL_VARS } from "./module-rail";
import { WorkspaceSwitcher } from "./module-switcher";
import { NavArrows } from "./nav-arrows";

/**
 * The sidebar's top row, on the window's material (not on a phone). In the desktop app: past the
 * traffic lights, search, then back and forward. In a browser, which has its own back and
 * forward and no traffic lights: the workspace switcher where the lights would sit (but in
 * settings, whose nav has its own), and search at the row's end. There the page's card runs to
 * the window's top, so the row moves down to centre on the card's header (the card is 6px down,
 * past its 1px edge), level with the page's title.
 */
export function TitleBar() {
  const { isMobile } = useSidebar();
  const settings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  if (isMobile) return null;
  return (
    <div
      className={cn(
        "fixed start-0 z-35 flex items-center justify-end gap-0.5 pe-2",
        desktop.isDesktop ? "top-0 h-12" : "top-[7px] h-bar",
        SHELL_VARS,
        "w-(--sidebar-width)",
        desktop.platform === "mac" ? "ps-[88px]" : "ps-2",
      )}
    >
      {!desktop.isDesktop && !settings && (
        <span className="me-auto flex min-w-0">
          <WorkspaceSwitcher chevron />
        </span>
      )}
      <SearchButton />
      {desktop.isDesktop && <NavArrows />}
    </div>
  );
}
