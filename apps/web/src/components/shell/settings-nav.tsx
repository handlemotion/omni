import { useLocation } from "@tanstack/react-router";
import { IconChevronLeft } from "@/components/icons/central";
import { ACCOUNT_PAGE, useWorkspacePages } from "@/components/settings/settings-pages";
import { settingsBackHref } from "@/hooks/use-settings.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { SidebarRow } from "./sidebar-row";

/** Settings' pages as rows in the sidebar, under the way back to mail. */
export function SettingsNav() {
  const workspace = useWorkspaceSlug();
  const pages = [ACCOUNT_PAGE, ...useWorkspacePages()];
  const current = useLocation({
    select: (location) => location.pathname.split("/")[3] ?? "account",
  });
  return (
    <nav aria-label="Settings" className="flex flex-col gap-0.5 py-1">
      <SidebarRow
        href={settingsBackHref()}
        icon={<IconChevronLeft />}
        name="Back"
        isCurrent={false}
      />
      {pages.map((page) => (
        <SidebarRow
          key={page.id}
          href={workspaceHref(workspace, `/settings/${page.id}`)}
          icon={page.icon}
          name={page.title}
          isCurrent={current === page.id}
        />
      ))}
    </nav>
  );
}
