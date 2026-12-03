import { useLocation } from "@tanstack/react-router";
import { Suspense, useState, type ReactNode } from "react";
import { shellPlaceOf } from "@/lib/modules.ts";
import { ModuleStrip } from "./module-strip";
import { useModules, useNavModule, type ModuleId } from "./module-switcher";

/**
 * The sidebar's nav: the module strip, then the shown module's own nav, which follows the URL.
 * Opening another module swaps it at once, with no slide. A module's nav mounts the first time
 * it is shown and stays mounted, hidden, so the way back finds it as it was (its scroll, its open
 * folders) without loading it again; mounting all of them up front would load every module's
 * sidebar data on each start. Notifications belong to no module, so on their page the nav stays
 * on the module you were in.
 */
export function ModuleNav({ pages }: { pages: Record<ModuleId, ReactNode> }) {
  const modules = useModules();
  const keep = useLocation({
    select: (location) => shellPlaceOf(location.pathname) === "notifications",
  });
  const current = useNavModule(keep);
  const [shown, setShown] = useState<ReadonlySet<ModuleId>>(() => new Set([current]));
  if (!shown.has(current)) setShown(new Set([...shown, current]));

  return (
    <>
      <ModuleStrip current={current} />
      {modules
        .filter((module) => shown.has(module.id))
        .map((module) => (
          <div
            key={module.id}
            data-module-nav={module.id}
            hidden={module.id !== current}
            className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 *:shrink-0"
          >
            <Suspense>{pages[module.id]}</Suspense>
          </div>
        ))}
    </>
  );
}
