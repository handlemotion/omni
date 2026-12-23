import { IconSearch as IconSearchRow } from "@/components/icons/central";
import { IconSearch } from "@/components/icons/sidebar";
import { Button } from "@/components/ui/button";
import { SidebarItem, SidebarLabel } from "@/components/ui/sidebar";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { openSearch } from "./command-menu";

type Scope = NonNullable<Parameters<typeof openSearch>[0]>["scope"];

/**
 * Search, as a row in a module's sidebar: opens the command menu, as `/` and ⌘K do, on that
 * module's own results where it has some (`scope`).
 */
export function SearchRow({ scope }: { scope?: Scope }) {
  return (
    <SidebarItem
      onPress={() => openSearch(scope && { q: "", scope })}
      tooltip="Search"
      aria-keyshortcuts="/"
    >
      <IconSearchRow className="size-icon" />
      <SidebarLabel>Search</SidebarLabel>
    </SidebarItem>
  );
}

/** Search in the mail list's header on a phone, where the sidebar is out of sight. */
export function SearchButton() {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label="Search"
        aria-keyshortcuts="/"
        onPress={() => openSearch()}
      >
        <IconSearch />
      </Button>
      <Tooltip>Search</Tooltip>
    </TooltipTrigger>
  );
}
