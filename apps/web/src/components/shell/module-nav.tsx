import { Suspense, useState, type ReactNode } from "react";
import { useSidebar } from "@/components/ui/sidebar";
import { useCurrentModule, useModules } from "./module-switcher";
import type { ModuleId } from "@/lib/modules.ts";

/**
 * The sidebar's nav: the shown module's own nav, which follows the URL (modules are picked from
 * the workspace switcher). Opening another module swaps it at once, with no slide. A module's nav
 * mounts the first time it is shown and stays mounted, hidden, so the way back finds it as it was
 * (its scroll, its open folders) without loading it again; mounting all of them up front would
 * load every module's sidebar data on each start. Each opens with the module's name, but
 * Calendar's, which opens with its month, and on a phone, whose switcher names it.
 */
export function ModuleNav({ pages }: { pages: Record<ModuleId, ReactNode> }) {
  const modules = useModules();
  const current = useCurrentModule();
  const { isMobile } = useSidebar();
  const [shown, setShown] = useState<ReadonlySet<ModuleId>>(() => new Set([current]));
  if (!shown.has(current)) setShown(new Set([...shown, current]));

  return modules
    .filter((module) => shown.has(module.id))
    .map((module) => (
      <div
        key={module.id}
        data-module-nav={module.id}
        hidden={module.id !== current}
        className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 *:shrink-0"
      >
        {!isMobile && module.id !== "calendar" && (
          <h2 className="-mb-3 flex h-8 items-center px-2 text-md">{module.label}</h2>
        )}
        <Suspense>{pages[module.id]}</Suspense>
      </div>
    ));
}
