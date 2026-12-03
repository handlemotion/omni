import { useNavigate } from "@tanstack/react-router";
import { useState, type ComponentType } from "react";
import { EmptyState } from "@/components/empty/empty-state";
import { SearchField, SearchInput } from "@/components/ui/search-field";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { RAIL_HIDDEN, useModules } from "./module-switcher";
import { tabTitle } from "./shell-tabs";

interface Place {
  id: string;
  label: string;
  Mark: ComponentType<{ className?: string }>;
  href: string;
}

const MODULE_PATHS: Record<string, string> = {
  mail: "/mail/inbox",
  files: "/files",
  pages: "/pages",
  calendar: "/calendar",
  meetings: "/meetings",
};

function usePlaces() {
  const workspace = useWorkspaceSlug();
  const modules = useModules().filter((m) => !RAIL_HIDDEN.has(m.id));
  const place = (id: string, path: string, label?: string) => {
    const href = workspaceHref(workspace, path);
    const title = tabTitle(href);
    return { id, label: label ?? title.label, Mark: title.Mark, href } satisfies Place;
  };
  return [
    ...modules.map((m) => place(m.id, MODULE_PATHS[m.id] ?? `/${m.id}`, m.label)),
    place("notifications", "/notifications"),
  ];
}

/**
 * A New tab: what it can open, the modules and Notifications, under a search box that filters
 * them by name (Return opens the first). Choosing one opens it in this tab. The index sits a
 * little above the middle of the card.
 */
export function NewTab() {
  const places = usePlaces();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = places.filter((p) => !q || p.label.toLowerCase().includes(q));
  const open = (place: Place | undefined) => place && void navigate({ href: place.href });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[420px] flex-col px-5 pt-14 pb-22">
        <div className="my-auto flex flex-col gap-6">
          <SearchField aria-label="Search modules" value={query} onChange={setQuery} autoFocus>
            <SearchInput
              placeholder="Search"
              onKeyDown={(event) => {
                if (event.key === "Enter") open(shown[0]);
              }}
            />
          </SearchField>
          {shown.length === 0 ? (
            <EmptyState figure="loupe" title="No matches" />
          ) : (
            <GridList
              aria-label="Open"
              selectionMode="none"
              className="bg-transparent"
              onAction={(key) => open(shown.find((p) => p.id === key))}
            >
              {shown.map((p) => (
                <GridListItem
                  key={p.id}
                  id={p.id}
                  textValue={p.label}
                  className="h-8 cursor-pointer gap-2.5 rounded-lg px-2 hover:bg-hover"
                >
                  <p.Mark className="size-icon shrink-0 text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground" />
                  <span className="truncate">{p.label}</span>
                </GridListItem>
              ))}
            </GridList>
          )}
        </div>
      </div>
    </div>
  );
}
