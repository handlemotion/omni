import { cn } from "cn";
import { SearchButton } from "@/components/search/search-trigger";
import { useSidebar } from "@/components/ui/sidebar";
import { desktop } from "@/lib/desktop.ts";
import { NavArrows } from "./nav-arrows";

/**
 * The sidebar's top row, on the window's material (not on a phone): past the traffic lights,
 * search, then back and forward. The page's card beside it runs to the window's top.
 */
export function TitleBar() {
  const { isMobile } = useSidebar();
  if (isMobile) return null;
  return (
    <div
      className={cn(
        "fixed start-0 top-0 z-35 flex h-12 w-(--sidebar-width) items-center justify-end gap-0.5 pe-2",
        "**:[--btn-overlay:var(--color-shell-hover)]! **:aria-expanded:[--btn-bg:var(--color-shell-hover)]!",
        desktop.platform === "mac" ? "ps-[88px]" : "ps-2",
      )}
    >
      <SearchButton />
      <NavArrows />
    </div>
  );
}
