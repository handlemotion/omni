import { cn } from "cn";
import type { ReactNode } from "react";
import { Sidebar, SidebarContent } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";
import { WorkspaceSwitcher } from "./module-switcher";
import { UpdateRow } from "./update-row";

/**
 * The sidebar, always open, on the window's material (`bg-shell`; see-through in the macOS app):
 * the module's own nav, then at its foot the workspace switcher (its menu holds settings; in a
 * browser it sits in the title row instead). Notifications sit at the tab row's far end
 * (`ShellTabs`). The title row above it (`TitleBar`) holds search, and in the desktop app back
 * and forward; the tabs over the page's card are places (`ShellTabs`). Its first row, the module
 * strip (`ModuleNav`), centers on the card's header, level with the page's title.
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

export const SHELL_VARS =
  "[--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!";

const PANEL =
  "mt-[calc(var(--spacing-title-row)+1px+(var(--spacing-bar)-2rem)/2)] gap-3 px-2 *:shrink-0";

function FootRow({ switcher }: { switcher: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {switcher && desktop.isDesktop && <WorkspaceSwitcher chevron placement="top start" />}
    </div>
  );
}
