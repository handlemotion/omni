import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { IconSettings, IconSettingsFilled } from "@/components/icons/central";
import { Sidebar, SidebarContent, SidebarItem, useSidebar } from "@/components/ui/sidebar";
import { PresenceStack } from "@/components/talk/presence-stack";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { isSettingsPath, useOpenSettings } from "@/hooks/use-settings.ts";
import { useCurrentModule, useModuleHref, useModules } from "./module-switcher";
import { UpdateRow } from "./update-row";

/**
 * The shown module's nav, on the white island that also holds the page: its top-left corner
 * rounded where the grey title bar and module rail meet it. Settings' nav uses it too, with a
 * `title`.
 */
export function RailSidebar({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Sidebar
      collapsible="none"
      closeButton={false}
      data-state="expanded"
      className="peer shrink-0 bg-transparent"
    >
      <SidebarContent className={PANEL}>
        {title && <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{title}</h2>}
        {children}
        <div className="mt-auto pb-2 empty:hidden">
          <UpdateRow />
        </div>
      </SidebarContent>
    </Sidebar>
  );
}

/** Hovers and the current row on the window's grey material (the title bar and the rail). */
export const SHELL_VARS =
  "[--sidebar-accent:var(--shell-current)] **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!";

const PANEL = "gap-3 rounded-tl-xl border-s border-t bg-background px-2 pt-1.5 *:shrink-0";

const TILE = "size-8 justify-center rounded-[9px] px-0 hover:bg-shell-hover *:[svg]:size-5";
const CURRENT = "bg-shell-current hover:bg-shell-current";

/**
 * The modules as a column of tiles on the window's grey, left of the island (not on a phone):
 * each module's own mark, the shown one on a white tile, the teammates and Settings at the foot.
 * A module opens where this window last showed it.
 */
export function ModuleRail() {
  const { isMobile } = useSidebar();
  const modules = useModules();
  const shown = useCurrentModule();
  const hrefOf = useModuleHref();
  const openSettings = useOpenSettings();
  const inSettings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  if (isMobile) return null;
  return (
    <nav
      aria-label="Modules"
      className={cn("flex w-13 shrink-0 flex-col items-center gap-1.5 pt-1.5 pb-2.5", SHELL_VARS)}
    >
      {modules.map((module) => {
        const current = !inSettings && module.id === shown;
        const Mark = module.icon;
        return (
          <RailTip key={module.id} label={module.label}>
            <SidebarItem
              data-rail={module.id}
              href={hrefOf(module.id)}
              isCurrent={current}
              aria-label={module.label}
              className={cn(TILE, current && CURRENT)}
            >
              <Mark />
            </SidebarItem>
          </RailTip>
        );
      })}
      <div className="mt-auto flex flex-col items-center gap-3">
        <PresenceStack />
        <RailTip label="Settings">
          <SidebarItem
            data-rail="settings"
            aria-label="Settings"
            isCurrent={inSettings}
            onPress={() => openSettings("general")}
            className={cn(TILE, "*:[svg]:size-4.5", inSettings && CURRENT)}
          >
            {inSettings ? <IconSettingsFilled /> : <IconSettings />}
          </SidebarItem>
        </RailTip>
      </div>
    </nav>
  );
}

function RailTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipTrigger>
      {children}
      <Tooltip placement="right">{label}</Tooltip>
    </TooltipTrigger>
  );
}
