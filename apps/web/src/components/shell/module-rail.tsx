import { useLocation, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import {
  IconConnections,
  IconSettings,
  IconSettingsFilled,
  IconUserRound,
} from "@/components/icons/central";
import {
  IconCalendarMark,
  IconCrmMark,
  IconDriveMark,
  IconMailMark,
  IconMeetingsMark,
} from "@/components/icons/module-marks";
import { SearchButton } from "@/components/search/search-trigger";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarExpanded,
  SidebarItem,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { PresenceStack } from "@/components/talk/presence-stack";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { isSettingsPath, useOpenSettings } from "@/hooks/use-settings.ts";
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
import { UpdateRow, UpdateTile } from "./update-row";
import { NavArrows } from "./nav-arrows";
import { IconSidebar } from "@/components/icons/sidebar";
import { desktop } from "@/lib/desktop.ts";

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

const PEEK_LEAVE_MS = 200;
let peeking = false;
let leaving = 0;
const listeners = new Set<() => void>();
const setPeeking = (next: boolean) => {
  window.clearTimeout(leaving);
  if (peeking === next) return;
  peeking = next;
  for (const listener of listeners) listener();
};

/** The closed sidebar's preview: shown while the pointer rests on the toggle or the panel. */
export const railPeek = {
  enter: () => setPeeking(true),
  leave: () => {
    window.clearTimeout(leaving);
    leaving = window.setTimeout(() => setPeeking(false), PEEK_LEAVE_MS);
  },
  stay: () => window.clearTimeout(leaving),
  end: () => setPeeking(false),
};

function useRailPeek() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => peeking,
  );
}

const TILE = "size-8 justify-center rounded-[9px] px-0 *:[svg]:size-4.5 hover:bg-shell-hover";
const ISLAND = "bg-background ring-1 ring-foreground/6 hover:bg-background";

/**
 * The sidebar, on the window's material (`bg-shell`; see-through in the macOS app): the modules
 * as a row of tabs (the current one a white island with its name, as Notion's), the module's own
 * nav, then settings at its foot with who is online, search and notifications opposite. The title
 * row above it (`TitleBar`) holds the workspace switcher, the sidebar toggle and back and forward.
 * Closed, the modules stand in a column of tiles and resting on the toggle previews the nav.
 */
export function RailSidebar({ title, children }: { title?: string; children: ReactNode }) {
  const { open } = useSidebar();
  const peek = useRailPeek() && !open;
  useEffect(() => {
    if (open) railPeek.end();
  }, [open]);
  if (open) {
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
            <SettingsRow />
          </div>
        </SidebarContent>
      </Sidebar>
    );
  }
  return (
    <Sidebar
      collapsible="none"
      closeButton={false}
      data-state="collapsed"
      className={cn("peer shrink-0 bg-transparent", RAIL_WIDTH, SHELL_VARS)}
    >
      <SidebarColumn />
      <div
        inert={!peek}
        aria-hidden={!peek || undefined}
        onPointerEnter={railPeek.stay}
        onPointerLeave={railPeek.leave}
        className={cn(
          "fixed top-1.5 bottom-1.5 z-30 flex w-(--sidebar-width) overflow-hidden rounded-xl border border-sidebar-border bg-background shadow-overlay [--sidebar-accent:var(--accent)]",
          desktop.platform === "mac" ? "start-20" : "start-14.5",
          "transition-[translate,opacity,visibility] duration-200 ease-(--ease-out) motion-reduce:transition-[opacity,visibility]",
          peek
            ? "visible translate-x-0 opacity-100"
            : "invisible -translate-x-3 opacity-0 motion-reduce:translate-x-0",
        )}
      >
        <SidebarExpanded>
          <SidebarContent className="w-full gap-3 px-2 pt-2 *:shrink-0">
            <ModuleTabs />
            {title && <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{title}</h2>}
            {children}
            <div className="mt-auto flex flex-col gap-2 pb-2">
              <UpdateRow />
              <SettingsRow />
            </div>
          </SidebarContent>
        </SidebarExpanded>
      </div>
    </Sidebar>
  );
}

const RAIL_WIDTH = desktop.platform === "mac" ? "w-20" : "w-14.5";

function SidebarColumn() {
  return (
    <div
      className={cn(
        "flex h-svh flex-col items-center gap-1 pb-2.5",
        desktop.platform === "mac" ? "pt-12" : "pt-2",
      )}
    >
      <WorkspaceSwitcher compact />
      <span className="flex" onPointerEnter={railPeek.enter} onPointerLeave={railPeek.leave}>
        <SidebarTrigger intent="ghost" size="sq-sm" aria-label="Open sidebar">
          <IconSidebar />
        </SidebarTrigger>
      </span>
      <NavArrows vertical />
      <div className="mt-auto flex flex-col items-center gap-1">
        <UpdateTile className="size-8 justify-center rounded-[9px] px-0" />
        <SearchButton />
        <NotificationsButton />
        <SettingsButton />
      </div>
    </div>
  );
}

const SHELL_VARS =
  "[--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]!";

const PANEL = "mt-12 gap-3 px-2 *:shrink-0";

function useRailModules() {
  const modules = useModules().filter((m) => !RAIL_HIDDEN.has(m.id));
  const inSettings = useLocation({
    select: (location) => isSettingsPath(location.pathname),
  });
  const pressed = usePressedModule();
  const workspace = useWorkspaceSlug();
  const openSettings = useOpenSettings();
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const keep = mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : "";
  const openModule = useOpenModule();
  const press = useModulePress();
  const menu = contextMenuProps((target) => {
    const tile = target.closest("[data-rail]")?.getAttribute("data-rail");
    if (tile === "settings") {
      return [
        { icon: IconUserRound, label: "Account settings", onAction: () => openSettings("profile") },
        {
          icon: IconSettings,
          label: "Workspace settings",
          onAction: () => openSettings("general"),
        },
        { icon: IconConnections, label: "Connections", onAction: () => openSettings("accounts") },
      ] satisfies ContextMenuEntry[];
    }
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
    inSettings,
    openSettings,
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

function SettingsRow() {
  const { menu, inSettings, openSettings } = useRailModules();
  return (
    <div {...menu} className="flex items-center gap-2">
      <RailTip label="Settings" placement="top">
        <SidebarItem
          data-rail="settings"
          aria-label="Settings"
          isCurrent={inSettings}
          onPress={() => openSettings("general")}
          className={cn(TILE, "w-auto px-[6.5px]", inSettings && ISLAND)}
        >
          {inSettings ? <IconSettingsFilled /> : <IconSettings />}
        </SidebarItem>
      </RailTip>
      <span className="ms-auto flex items-center gap-1">
        <PresenceStack />
        <SearchButton />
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

/** Settings as a bare icon, for the title row while the sidebar is closed. */
export function SettingsButton() {
  const openSettings = useOpenSettings();
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label="Settings"
        onPress={() => openSettings("general")}
      >
        <IconSettings />
      </Button>
      <Tooltip>Settings</Tooltip>
    </TooltipTrigger>
  );
}
