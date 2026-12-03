import { type ComponentType, type ReactNode } from "react";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { useModules } from "./module-switcher";
import { tabTitle } from "./shell-tabs";

interface Place {
  id: string;
  label: string;
  Mark: ComponentType<{ className?: string; "data-slot"?: string }>;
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
  const modules = useModules();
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
 * The + at the end of the tabs: a menu of what a tab can open, the modules and Notifications,
 * each with its filled glyph. Choosing one opens it in a new tab, in front.
 */
export function NewTabMenu({
  trigger,
  onOpen,
}: {
  trigger: ReactNode;
  onOpen: (href: string) => void;
}) {
  const places = usePlaces();
  return (
    <MenuTrigger>
      {trigger}
      <Menu placement="bottom start">
        {places.map((p) => (
          <MenuItem key={p.id} id={p.id} textValue={p.label} onAction={() => onOpen(p.href)}>
            <p.Mark data-slot="icon" />
            <MenuLabel>{p.label}</MenuLabel>
          </MenuItem>
        ))}
      </Menu>
    </MenuTrigger>
  );
}
