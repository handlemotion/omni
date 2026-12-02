import { useLocation, useSearch } from "@tanstack/react-router";
import { IconFileText } from "@/components/icons/central";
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
  pages: IconFileText,
  crm: IconCrmMark,
  calendar: IconCalendarMark,
  meetings: IconMeetingsMark,
};

const PATHS: Record<ModuleId, string> = {
  mail: "mail/inbox",
  files: "files",
  pages: "pages",
  crm: "crm/companies",
  calendar: "calendar",
  meetings: "meetings",
};

const ISLAND = "bg-background ring-1 ring-foreground/6 hover:bg-background";

/**
 * The sidebar, always open, on the window's material (`bg-shell`; see-through in the macOS app):
 * the modules as a row of tabs (the current one a white island with its name, as Notion's), the
 * module's own nav, then the workspace switcher at its foot (its menu holds settings) with
 * notifications opposite. The title row above it (`TitleBar`) holds search and back and forward.
 */
export function RailSidebar({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Sidebar
      collapsible="none"
      closeButton={false}
      data-state="expanded"
      className={cn("peer shrink-0 bg-transparent", SHELL_VARS)}
    >
      <SidebarContent className={PANEL}>
        <ModuleTabs />
        {title && <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{title}</h2>}
        {children}
        <div className="mt-auto flex flex-col gap-2 pb-2">
          <UpdateRow />
          <FootRow switcher={!title} />
        </div>
      </SidebarContent>
    </Sidebar>
  );
}

const SHELL_VARS =
  "[--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!";

const PANEL = "mt-12 gap-3 px-2 *:shrink-0";

function useRailModules() {
  const modules = useModules().filter((m) => !RAIL_HIDDEN.has(m.id));
  const inSettings = useLocation({
    select: (location) => isSettingsPath(location.pathname),
  });
  const pressed = usePressedModule();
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
  return {
    modules,
    menu,
    current: inSettings ? null : pressed,
    href: (id: ModuleId) => `/${encodeURIComponent(workspace)}/${PATHS[id]}${keep}`,
    press,
  };
}

function ModuleTabs() {
  const { modules, menu, current, href, press } = useRailModules();
  return (
    <nav {...menu} aria-label="Modules" className="flex items-center gap-1">
      {modules.map((module) => {
        const isCurrent = module.id === current;
        const Mark = MARKS[module.id];
        const tab = (
          <SidebarItem
            key={module.id}
            data-rail={module.id}
            href={href(module.id)}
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
          <RailTip key={module.id} label={module.label} placement="bottom">
            {tab}
          </RailTip>
        );
      })}
    </nav>
  );
}

function FootRow({ switcher }: { switcher: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {switcher && <WorkspaceSwitcher chevron placement="top start" />}
      <span className="ms-auto flex items-center gap-1">
        <NotificationsButton />
      </span>
    </div>
  );
}

function RailTip({
  label,
  placement = "right",
  children,
}: {
  label: string;
  placement?: "right" | "bottom" | "top";
  children: ReactNode;
}) {
  return (
    <TooltipTrigger>
      {children}
      <Tooltip placement={placement}>{label}</Tooltip>
    </TooltipTrigger>
  );
}
