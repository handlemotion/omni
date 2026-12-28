import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { IconCompose } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { desktop } from "@/lib/desktop.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import { AccountsFilter } from "./accounts-filter";
import { MailSearch } from "./mail-search.tsx";
import { MailTabs } from "./mail-tabs";
import { SettingsTabs } from "./settings-tabs";
import { UpdateButton } from "./update-button";
import { useWindowControls } from "./window-controls";
import { WorkspaceSwitcher } from "./workspace-switcher";

/**
 * The app's one bar, on the page's own white: the workspace's mark (its menu), Mail's views (or
 * Settings' pages) as tabs, then search, the accounts shown and Compose. On a phone the tabs take
 * a second row. In the desktop app it is the window's title bar: past the traffic lights on a Mac,
 * short of the window controls on Windows.
 */
export function TopBar() {
  const controls = useWindowControls();
  const inSettings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  return (
    <header
      className={cn(
        "relative z-20 flex shrink-0 flex-wrap items-center gap-x-1.5 px-2 md:h-bar md:flex-nowrap",
        controls && "md:pe-36.5",
        desktop.platform === "mac" && "md:ps-23.5",
      )}
    >
      <div className="me-1.5 flex h-bar items-center gap-0.5">
        <WorkspaceSwitcher />
      </div>
      <div className="order-last flex h-bar min-w-0 basis-full items-center md:order-none md:flex-1 md:basis-0">
        {inSettings ? <SettingsTabs /> : <MailTabs />}
      </div>
      <div className="ms-auto flex h-bar shrink-0 items-center max-md:min-w-0 max-md:flex-1 max-md:justify-end gap-1.5">
        <UpdateButton />
        {!inSettings && (
          <>
            <MailSearch />
            <AccountsFilter />
            <TooltipTrigger>
              <Button
                aria-label="Compose"
                className="gap-x-1.5 ps-2.5 pe-3 max-md:px-2"
                aria-keyshortcuts={ariaKeyShortcuts("compose")}
                onPress={() => openCompose()}
              >
                <IconCompose />
                <span className="max-md:hidden">Compose</span>
              </Button>
              <Tooltip>Compose</Tooltip>
            </TooltipTrigger>
          </>
        )}
      </div>
    </header>
  );
}
