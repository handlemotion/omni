import { useLocation } from "@tanstack/react-router";
import { IconChevronLeft } from "@/components/icons/central";
import {
  type PageDefinition,
  useAccountPages,
  useWorkspacePages,
} from "@/components/settings/settings-pages";
import { settingsBackHref } from "@/hooks/use-settings.ts";
import { useCurrentWorkspace, useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { SidebarRow } from "./sidebar-row";

const GROUP_HEADING =
  "mt-2.5 flex h-8 shrink-0 items-center px-2.5 text-xs font-medium text-muted-foreground";

/** Settings' pages as rows in the sidebar, grouped into Personal and the active workspace. */
export function SettingsNav() {
  const workspace = useWorkspaceSlug();
  const currentWorkspace = useCurrentWorkspace();
  const accountPages = useAccountPages();
  const workspacePages = useWorkspacePages();
  const current = useLocation({
    select: (location) => location.pathname.split("/")[3] ?? "profile",
  });
  const row = (page: PageDefinition) => (
    <SidebarRow
      key={page.id}
      href={workspaceHref(workspace, `/settings/${page.id}`)}
      icon={<page.icon />}
      name={page.title}
      isCurrent={current === page.id}
    />
  );
  return (
    <nav aria-label="Settings" className="flex flex-col gap-0.5 py-1">
      <SidebarRow
        href={settingsBackHref()}
        icon={<IconChevronLeft />}
        name="Back"
        isCurrent={false}
      />
      <h2 className={GROUP_HEADING}>Personal</h2>
      {accountPages.map(row)}
      <h2 className={GROUP_HEADING}>{currentWorkspace?.name ?? "Workspace"}</h2>
      {workspacePages.map(row)}
    </nav>
  );
}
