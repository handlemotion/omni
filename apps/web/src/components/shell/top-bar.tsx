import { useLocation } from "@tanstack/react-router";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { AccountsFilter } from "./accounts-filter";
import { ComposeButton } from "./compose-button";
import { MailSearch } from "./mail-search.tsx";
import { MailTabs } from "./mail-tabs";
import { SettingsTabs } from "./settings-tabs";
import { UpdateButton } from "./update-button";
import { WorkspaceSwitcher } from "./workspace-switcher";

export const ON_GROUND =
  "[--accent:var(--shell-current)] [--background:var(--card)] [--color-accent:var(--shell-current)] [--color-background:var(--card)]";

/**
 * A phone's bar, in place of the sidebar: the workspace's mark (its menu), search, the accounts
 * shown and Compose, then Mail's views (or Settings' pages) as tabs in a second row.
 */
export function TopBar() {
  const inSettings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  return (
    <header
      className={`relative z-20 flex shrink-0 flex-wrap items-center gap-x-1.5 ps-3 pe-1 ${ON_GROUND}`}
    >
      <div className="me-1.5 flex h-bar items-center">
        <WorkspaceSwitcher />
      </div>
      <div className="flex h-bar min-w-0 flex-1 items-center justify-end gap-1.5">
        <UpdateButton />
        {!inSettings && (
          <>
            <MailSearch />
            <AccountsFilter />
            <ComposeButton />
          </>
        )}
      </div>
      <div className="flex h-bar min-w-0 basis-full items-center">
        {inSettings ? <SettingsTabs /> : <MailTabs />}
      </div>
    </header>
  );
}
