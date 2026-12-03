import { cn } from "cn";
import { Link } from "@/components/ui/link";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useCounts } from "@/hooks/use-mail.ts";
import { useModuleHref, useModules } from "./module-switcher";
import type { ModuleId } from "@/lib/modules.ts";

/** The strip's track and tiles, shared with the Pages sidebar's row of views. */
export const STRIP_TRACK = "rounded-lg bg-shell-hover p-0.5";
export const STRIP_TILE =
  "relative flex h-7 items-center justify-center rounded-md text-muted-foreground outline-hidden hover:bg-hover hover:text-foreground focus-visible:inset-ring focus-visible:inset-ring-sidebar-ring";
export const STRIP_CURRENT =
  "bg-background text-foreground inset-ring inset-ring-border hover:bg-background";

/**
 * The modules, atop the sidebar: a tile per module on one track, as the Pages sidebar draws its
 * views, each its module's filled glyph alone with its name in a tooltip, the one shown a white
 * island. A tile links to the page this tab last showed in its module, else the module's home
 * (`useModuleHref`), in the tab in front; the nav under it swaps at once. Mail's tile has a dot
 * while the Inbox has unread mail and another module is shown.
 *
 * The strip is one 32px row (28px tiles in a 2px track), so as the sidebar's first row it sits
 * centred on the card's header, level with the page's title. It keeps 20px to the nav under it
 * (the sidebar's 12px gap and 8px of its own), a little more than the nav's rows keep between
 * them, so it reads as the nav's header rather than its first row.
 */
export function ModuleStrip({ current }: { current: ModuleId }) {
  const modules = useModules();
  const hrefOf = useModuleHref();
  const unread = useCounts().data?.counts.some((count) => count.unread > 0) ?? false;
  return (
    <nav
      aria-label="Modules"
      className={cn("mb-2 grid auto-cols-fr grid-flow-col gap-0.5", STRIP_TRACK)}
    >
      {modules.map((module) => {
        const isCurrent = module.id === current;
        return (
          <TooltipTrigger key={module.id} delay={400}>
            <Link
              href={hrefOf(module.id)}
              aria-label={module.label}
              aria-current={isCurrent ? "page" : undefined}
              className={cn(STRIP_TILE, isCurrent && STRIP_CURRENT)}
            >
              <module.icon className="size-icon" />
              {module.id === "mail" && unread && !isCurrent && (
                <span
                  aria-hidden
                  className="absolute end-[calc(50%-11px)] top-1 size-1.5 rounded-full bg-primary"
                />
              )}
            </Link>
            <Tooltip>{module.label}</Tooltip>
          </TooltipTrigger>
        );
      })}
    </nav>
  );
}
