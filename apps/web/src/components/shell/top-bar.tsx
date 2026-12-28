import { cn } from "cn";
import { IconCompose, IconSearch } from "@/components/icons/central";
import { openSearch } from "@/components/search/command-menu";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { desktop } from "@/lib/desktop.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import { AccountsFilter } from "./accounts-filter";
import { MailTabs } from "./mail-tabs";
import { NavArrows } from "./nav-arrows";
import { UpdateButton } from "./update-button";
import { useWindowControls } from "./window-controls";
import { WorkspaceSwitcher } from "./workspace-switcher";

/**
 * The app's one bar, on the page's own white: the workspace's mark (its menu), Mail's views as
 * tabs, then search, the accounts shown and Compose. On a phone the tabs take a second row. In
 * the desktop app it is the window's title bar: past the traffic lights on a Mac, short of the
 * window controls on Windows, with back and forward.
 */
export function TopBar() {
  const controls = useWindowControls();
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-1.5 bg-background px-2 md:h-bar md:flex-nowrap",
        controls && "md:pe-36.5",
        desktop.platform === "mac" && "md:ps-22.5",
      )}
    >
      <div className="flex h-bar items-center gap-0.5">
        <WorkspaceSwitcher />
        {desktop.isDesktop && <NavArrows />}
      </div>
      <div className="order-last flex h-bar min-w-0 basis-full items-center md:order-none md:flex-1 md:basis-0">
        <MailTabs />
      </div>
      <div className="ms-auto flex h-bar shrink-0 items-center gap-1.5">
        <UpdateButton />
        <TooltipTrigger>
          <Button
            intent="ghost"
            size="sq-sm"
            aria-label="Search"
            aria-keyshortcuts={ariaKeyShortcuts("search")}
            onPress={() => openSearch()}
          >
            <IconSearch />
          </Button>
          <Tooltip>Search</Tooltip>
        </TooltipTrigger>
        <AccountsFilter />
        <TooltipTrigger>
          <Button
            intent="outline"
            size="sq-sm"
            aria-label="Compose"
            aria-keyshortcuts={ariaKeyShortcuts("compose")}
            onPress={() => openCompose()}
          >
            <IconCompose />
          </Button>
          <Tooltip>Compose</Tooltip>
        </TooltipTrigger>
      </div>
    </header>
  );
}
