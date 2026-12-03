import { useLocation, useSearch } from "@tanstack/react-router";
import { cn } from "cn";
import type { ComponentType } from "react";
import {
  IconCalendarMark,
  IconCrmMark,
  IconDriveMark,
  IconMailMark,
  IconMeetingsMark,
  IconPagesMark,
} from "@/components/icons/module-marks";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { Link } from "@/components/ui/link";
import { useSidebar } from "@/components/ui/sidebar";
import { isSettingsPath } from "@/hooks/use-settings.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import {
  RAIL_HIDDEN,
  useModulePress,
  useModules,
  useOpenModule,
  usePressedModule,
  warmModule,
  type ModuleId,
} from "./module-switcher";

const MARKS: Record<ModuleId, ComponentType<{ className?: string }>> = {
  mail: IconMailMark,
  files: IconDriveMark,
  pages: IconPagesMark,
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

function useTabModules() {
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
    const tab = target.closest("[data-rail]")?.getAttribute("data-rail");
    const picked = modules.find((m) => m.id === tab);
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

const FLARE_START =
  "before:pointer-events-none before:absolute before:right-full before:bottom-0 before:size-[9px] before:[background:radial-gradient(circle_at_0_0,transparent_7.5px,var(--card-edge)_8px,var(--card-edge)_8.5px,transparent_9px),radial-gradient(circle_at_0_0,transparent_8px,var(--background)_8.5px)]";
const FLARE_END =
  "after:pointer-events-none after:absolute after:bottom-0 after:left-full after:size-[9px] after:[background:radial-gradient(circle_at_100%_0,transparent_7.5px,var(--card-edge)_8px,var(--card-edge)_8.5px,transparent_9px),radial-gradient(circle_at_100%_0,transparent_8px,var(--background)_8.5px)]";

const TAB =
  "group/tab relative -mb-px flex h-10 shrink-0 items-start rounded-t-xl border border-b-0 ps-0.5 pe-1.5 text-sm -outline-offset-2 focus-visible:outline-2";
const CURRENT = "border-card-edge bg-background text-foreground";
const IDLE = "border-transparent text-muted-foreground hover:text-foreground";
const FACE = "flex h-8 items-center gap-2 rounded-lg px-2";

/**
 * The modules as browser tabs over the page's card, on the window's material (not on a phone,
 * where the sidebar's foot switches modules): each its mark and name. In settings none is
 * current, and each leads back to its module.
 *
 * The top row shares one line through every mark, 24px down, where the macOS traffic lights sit:
 * the sidebar's title row, these tabs, a right panel's header. The row is 46px (`h-title-row`):
 * a 44px bar 2px under the window's top, so the card starts at its foot, as a right panel's island
 * does under its own 44px header. A tab is 40px, its top 7px down and its foot 1px into the card,
 * with a hairline on top (transparent but on the current one); its 32px face sits right under that
 * hairline, centred on the line, so the label keeps 12px above it and the card's white below.
 * Its mark sits 12px in from the tab's left edge, the label 16px from its right. The hover is the
 * face as a pill, clear of the card.
 *
 * The current tab is the card's white, joined to it as a browser draws tabs: top corners rounded as
 * the card's (8px), its sides the card's hairline, covering the card's edge under it, and at its
 * foot a flare each way into the card's top edge. A flare is a 9px square (the 8px curve and the
 * hairline), the ring centred on its corner away from the tab, so the ring meets the tab's side in
 * the flare's last column and the card's edge in its last row: white outside the ring, the material
 * inside. The first tab is flush with the card's left edge: no flare there, and the card's corner
 * under it goes square (`data-flush`, read by the card).
 */
export function ModuleTabs() {
  const { isMobile } = useSidebar();
  const { modules, menu, current, href, press } = useTabModules();
  if (isMobile) return null;
  return (
    <nav
      {...menu}
      aria-label="Modules"
      className="relative z-10 flex h-title-row shrink-0 items-end gap-1 pe-2"
    >
      {modules.map((module, at) => {
        const isCurrent = module.id === current;
        const flush = at === 0;
        const Mark = MARKS[module.id];
        return (
          <Link
            key={module.id}
            data-rail={module.id}
            data-flush={isCurrent && flush ? "" : undefined}
            href={href(module.id)}
            aria-label={module.label}
            aria-current={isCurrent ? "page" : undefined}
            onHoverStart={() => warmModule(module.id)}
            onPress={() => press(module.id)}
            className={cn(TAB, isCurrent ? [CURRENT, !flush && FLARE_START, FLARE_END] : IDLE)}
          >
            <span className={cn(FACE, !isCurrent && "group-hover/tab:bg-shell-hover")}>
              <Mark className="size-4.5 shrink-0" />
              <span className="truncate">{module.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
