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
import { IconSearch } from "@/components/icons/sidebar";
import { openSearch } from "@/components/search/command-menu";
import { Button } from "@/components/ui/button";
import { Keyboard } from "@/components/ui/keyboard";
import {
  Sidebar,
  SidebarContent,
  SidebarExpanded,
  SidebarItem,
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
  useCurrentModule,
  useModulePress,
  useModules,
  useOpenModule,
  usePressedModule,
  warmModule,
  type ModuleId,
} from "./module-switcher";
import { UpdateRow, UpdateTile } from "./update-row";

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

const ON_SHELL = "hover:bg-shell-hover **:[--btn-overlay:var(--color-shell-hover)]!";
const TILE_SHAPE = "size-8 justify-center rounded-[9px] px-0 *:[svg]:size-4.5";
const TILE = `${TILE_SHAPE} hover:bg-shell-hover`;
const ISLAND = "bg-background ring-1 ring-foreground/6 hover:bg-background";

/**
 * The sidebar, on the window's material (`bg-shell`; see-through in the macOS app): search and
 * notifications, the modules as a row of tabs (the current one a white island with its name, as
 * Notion's), the module's own nav, then settings and who is online at its foot. The title row
 * above it (`TitleBar`) holds the workspace switcher, the sidebar toggle and back and forward.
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
          <div className="flex items-center gap-1">
            <SearchRow />
            <NotificationsButton />
          </div>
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
      className={cn("peer w-14.5 shrink-0 bg-transparent", SHELL_VARS)}
    >
      <div className="flex min-h-0 flex-1">
        <ModuleRail />
        <div
          inert={!peek}
          aria-hidden={!peek || undefined}
          onPointerEnter={railPeek.stay}
          onPointerLeave={railPeek.leave}
          className={cn(
            "fixed start-14.5 top-12 bottom-1.5 z-30 flex w-(--sidebar-width) overflow-hidden rounded-xl border border-sidebar-border bg-background shadow-overlay",
            "transition-[translate,opacity,visibility] duration-200 ease-(--ease-out) motion-reduce:transition-[opacity,visibility]",
            peek
              ? "visible translate-x-0 opacity-100"
              : "invisible -translate-x-3 opacity-0 motion-reduce:translate-x-0",
          )}
        >
          <SidebarExpanded>
            <SidebarContent className="w-full px-2 pt-2 *:shrink-0">
              {title && <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{title}</h2>}
              {children}
            </SidebarContent>
          </SidebarExpanded>
        </div>
      </div>
    </Sidebar>
  );
}

const SHELL_VARS =
  "[--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]!";

const PANEL = "mt-12 gap-3 px-2 *:shrink-0";

function SearchRow() {
  const module = useCurrentModule();
  return (
    <Button
      intent="outline"
      size="md"
      aria-label="Search"
      aria-keyshortcuts="/"
      className="min-w-0 flex-1 justify-start px-2 font-normal text-muted-foreground"
      onPress={() => openSearch(module === "files" ? { q: "", scope: "files" } : undefined)}
    >
      <IconSearch />
      Search
      <Keyboard className="ms-auto bg-transparent">/</Keyboard>
    </Button>
  );
}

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
              "w-auto shrink-0 justify-center gap-1.5 rounded-[9px] *:[svg]:size-4.5",
              isCurrent ? `ps-2 pe-2.5 ${ISLAND}` : "size-8 px-0 hover:bg-shell-hover",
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
          className={cn(TILE, "w-8", inSettings && ISLAND)}
        >
          {inSettings ? <IconSettingsFilled /> : <IconSettings />}
        </SidebarItem>
      </RailTip>
      <span className="ms-auto flex items-center">
        <PresenceStack />
      </span>
    </div>
  );
}

function ModuleRail() {
  const { modules, menu, current, href, press, inSettings, openSettings } = useRailModules();
  return (
    <nav
      {...menu}
      aria-label="Modules"
      className={cn("flex w-14.5 shrink-0 flex-col items-center gap-1.75 pt-12 pb-3.25", ON_SHELL)}
    >
      {modules.map((module) => {
        const isCurrent = module.id === current;
        const Mark = MARKS[module.id];
        return (
          <RailTip key={module.id} label={module.label}>
            <SidebarItem
              data-rail={module.id}
              href={href(module.id)}
              isCurrent={isCurrent}
              aria-label={module.label}
              onHoverStart={() => warmModule(module.id)}
              onPress={() => press(module.id)}
              className={cn(TILE, "*:[svg]:size-5", isCurrent && ISLAND)}
            >
              <Mark />
            </SidebarItem>
          </RailTip>
        );
      })}
      <div className="mt-auto flex flex-col items-center gap-1.75">
        <UpdateTile className={TILE_SHAPE} />
        <NotificationsButton />
        <RailTip label="Settings">
          <SidebarItem
            data-rail="settings"
            aria-label="Settings"
            isCurrent={inSettings}
            onPress={() => openSettings("general")}
            className={cn(TILE, inSettings && ISLAND)}
          >
            {inSettings ? <IconSettingsFilled /> : <IconSettings />}
          </SidebarItem>
        </RailTip>
      </div>
    </nav>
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
