import { cn } from "cn";
import type { ReactNode } from "react";
import { Sidebar, SidebarContent } from "@/components/ui/sidebar";
import { NotificationsButton } from "./notifications";
import { WorkspaceSwitcher } from "./module-switcher";
import { UpdateRow } from "./update-row";

/**
 * The sidebar, always open, on the window's material (`bg-shell`; see-through in the macOS app):
 * the module's own nav, then the workspace switcher at its foot (its menu holds settings) with
 * notifications opposite. The title row above it (`TitleBar`) holds search and back and forward;
 * the modules are tabs over the page's card (`ModuleTabs`). Its nav starts at the card's top.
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

const SHELL_VARS =
  "[--sidebar-accent:var(--background)] **:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!";

const PANEL = "mt-title-row gap-3 px-2 *:shrink-0";

function FootRow({ switcher }: { switcher: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {switcher && <WorkspaceSwitcher chevron placement="top start" />}
      <span className="ms-auto me-[4.5px] flex items-center gap-1">
        <NotificationsButton />
      </span>
    </div>
  );
}
