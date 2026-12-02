import { useLocation, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import type { ComponentType, ReactNode } from "react";
import {
  IconCalendarMark,
  IconCrmMark,
  IconDriveMark,
  IconMailMark,
  IconMeetingsMark,
} from "@/components/icons/module-marks";
import { Sidebar, SidebarContent, SidebarItem } from "@/components/ui/sidebar";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { NotificationsButton } from "./notifications";
import {
  RAIL_HIDDEN,
  useModulePress,
  useModules,
  useOpenModule,
  usePressedModule,
  warmModule,
  type ModuleId,
  WorkspaceSwitcher,
} from "./module-switcher";
import { UpdateRow } from "./update-row";

const MARKS: Record<ModuleId, ComponentType<{ className?: string }>> = {
  mail: IconMailMark,
  files: IconDriveMark,
  crm: IconCrmMark,
  calendar: IconCalendarMark,
  meetings: IconMeetingsMark,
};

const PATHS: Record<ModuleId, string> = {
  mail: "mail/inbox",
  files: "files",
  crm: "crm/companies",
  calendar: "calendar",
  meetings: "meetings",
};

const ISLAND = "bg-background ring-1 ring-foreground/6 hover:bg-background";

/**
 * The sidebar, always open, on the window's material (`bg-shell`; see-through in the macOS app):
 * the modules as a row of tabs (the current one a white island with its name, as Notion's), the
 * module's own nav, then the workspace switcher at its foot (settings live in its menu) with
 * notifications opposite. The title row above it (`TitleBar`) holds search and back and forward.
 */
export function RailSidebar({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Sidebar
      collapsible="none"
      closeButton={false}
      data-state="expanded"
      className="peer shrink-0 bg-transparent [--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!"
    >
      <SidebarContent className="mt-12 gap-3 px-2 *:shrink-0">
        <ModuleTabs />
        {title && <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{title}</h2>}
        {children}
        <div className="mt-auto flex flex-col gap-2 pb-2">
          <UpdateRow />
          <WorkspaceSwitcher chevron end={<NotificationsButton />} />
        </div>
      </SidebarContent>
    </Sidebar>
  );
}

function ModuleTabs() {
  const modules = useModules().filter((m) => !RAIL_HIDDEN.has(m.id));
  const inSettings = useLocation({
    select: (location) => isSettingsPath(location.pathname),
  });
  const pressed = usePressedModule();
  const current = inSettings ? null : pressed;
  const workspace = useWorkspaceSlug();
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const keep = mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : "";
  const openModule = useOpenModule();
  const press = useModulePress();
  const menu = contextMenuProps((target) => {
    const tile = target.closest("[data-rail]")?.getAttribute("data-rail");
    const picked = modules.find((m) => m.id === tile);
    if (!picked) return null;
    return [
      {
        icon: MARKS[picked.id],
        label: `Open ${picked.label}`,
        onAction: () => void openModule(picked.id),
      },
    ] satisfies ContextMenuEntry[];
  }, "Module actions");
  return (
    <nav {...menu} aria-label="Modules" className="flex items-center gap-1">
      {modules.map((module) => {
        const isCurrent = module.id === current;
        const Mark = MARKS[module.id];
        const tab = (
          <SidebarItem
            key={module.id}
            data-rail={module.id}
            href={`/${encodeURIComponent(workspace)}/${PATHS[module.id]}${keep}`}
            isCurrent={isCurrent}
            aria-label={module.label}
            onHoverStart={() => warmModule(module.id)}
            onPress={() => press(module.id)}
            className={cn(
              "h-8 w-auto shrink-0 justify-center gap-1.5 rounded-[9px] *:[svg]:size-4.5",
              isCurrent ? `ps-[6.5px] pe-2.5 ${ISLAND}` : "px-[6.5px] hover:bg-shell-hover",
            )}
          >
            <Mark />
            {isCurrent && <span className="truncate">{module.label}</span>}
          </SidebarItem>
        );
        return isCurrent ? (
          tab
        ) : (
          <TooltipTrigger key={module.id}>
            {tab}
            <Tooltip placement="bottom">{module.label}</Tooltip>
          </TooltipTrigger>
        );
      })}
    </nav>
  );
}
