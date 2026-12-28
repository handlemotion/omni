import { useLocation } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { IconSearch, IconSettingsGear1 } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { isSettingsPath, useToggleSettings } from "@/hooks/use-settings.ts";
import { runShortcut, useShortcut } from "@/hooks/use-shortcuts.ts";
import { desktop } from "@/lib/desktop.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import { AccountsFilter } from "./accounts-filter";
import { MailNav } from "./mail-nav";
import { UpdateButton } from "./update-button";
import { WorkspaceSwitcher } from "./workspace-switcher";

const ON_GROUND =
  "[--accent:var(--shell-current)] [--background:var(--card)] [--color-accent:var(--shell-current)] [--color-background:var(--card)]";

const SettingsNav = lazy(() => import("./settings-nav").then((m) => ({ default: m.SettingsNav })));

const openSearch = () => void runShortcut("commandMenu");

/**
 * The shell's left column, on the ground itself: the workspace (its menu), the accounts shown and
 * Mail's views, or Settings' pages, with search and settings at its foot. The desktop app
 * swaps the ends: the icons go up beside the traffic lights and the workspace to the foot.
 */
export function Sidebar() {
  const inSettings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  useShortcut("search", openSearch);
  const icons = <SidebarIcons inSettings={inSettings} />;
  return (
    <header className={`flex w-67.5 shrink-0 flex-col gap-2 p-2 ${ON_GROUND}`}>
      {desktop.isDesktop ? (
        <div
          className={`-mt-2 flex h-10 shrink-0 items-center pt-1 ${desktop.platform === "mac" ? "justify-end pe-0.5" : "ps-1"}`}
        >
          {icons}
        </div>
      ) : (
        <WorkspaceSwitcher named />
      )}
      {!inSettings && <AccountsFilter wide />}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain">
        {inSettings ? (
          <Suspense fallback={null}>
            <SettingsNav />
          </Suspense>
        ) : (
          <MailNav />
        )}
      </div>
      <div className="flex justify-end empty:hidden">
        <UpdateButton />
      </div>
      {desktop.isDesktop ? (
        <WorkspaceSwitcher named atFoot />
      ) : (
        <div className="flex h-8 shrink-0 items-center ps-1">{icons}</div>
      )}
    </header>
  );
}

function SidebarIcons({ inSettings }: { inSettings: boolean }) {
  const toggleSettings = useToggleSettings();
  return (
    <div className="flex items-center gap-1.5 [--color-muted-foreground:var(--subtle-foreground)]">
      <TooltipTrigger>
        <Button
          intent="ghost"
          size="sq-sm"
          aria-label="Search"
          aria-keyshortcuts={ariaKeyShortcuts("search")}
          className="rounded-xl"
          onPress={openSearch}
        >
          <IconSearch />
        </Button>
        <Tooltip>Search</Tooltip>
      </TooltipTrigger>
      <TooltipTrigger>
        <Button
          intent="ghost"
          size="sq-sm"
          aria-label="Settings"
          aria-pressed={inSettings}
          aria-keyshortcuts={ariaKeyShortcuts("settings")}
          className="rounded-xl"
          onPress={toggleSettings}
        >
          <IconSettingsGear1 />
        </Button>
        <Tooltip>Settings</Tooltip>
      </TooltipTrigger>
    </div>
  );
}
