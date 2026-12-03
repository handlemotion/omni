import { cn } from "cn";
import type { ReactNode } from "react";
import { IconPlus } from "@/components/icons/central";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { useModules } from "./module-switcher";
import { tabTitle } from "./shell-tabs";

const MODULE_PATHS: Record<string, string> = {
  mail: "/mail/inbox",
  files: "/files",
  pages: "/pages",
  calendar: "/calendar",
  meetings: "/meetings",
};

function usePlaces() {
  const workspace = useWorkspaceSlug();
  return useModules().map((m) => {
    const href = workspaceHref(workspace, MODULE_PATHS[m.id] ?? `/${m.id}`);
    return { id: m.id, label: m.label, Mark: tabTitle(href).Mark, href };
  });
}

const EASE = "ease-[cubic-bezier(0.23,1,0.32,1)]";

const MORPH = cn(
  "group/new-tab transition-[opacity,clip-path] duration-200 data-ending-style:duration-150",
  EASE,
  "[clip-path:inset(-32px_round_var(--popover-radius))]",
  "data-starting-style:scale-100 data-ending-style:scale-100",
  "data-starting-style:[clip-path:inset(4px_calc(100%_-_36px)_calc(100%_-_36px)_4px_round_var(--radius-lg))]",
  "data-ending-style:[clip-path:inset(4px_calc(100%_-_36px)_calc(100%_-_36px)_4px_round_var(--radius-lg))]",
  "motion-reduce:[clip-path:none] motion-reduce:data-starting-style:[clip-path:none] motion-reduce:data-ending-style:[clip-path:none]",
);

const SPIN = cn(
  "rotate-45 text-subtle-foreground transition-[rotate,scale] duration-200 group-data-ending-style/new-tab:duration-150",
  EASE,
  "group-data-starting-style/new-tab:rotate-0 group-data-starting-style/new-tab:scale-[1.143]",
  "group-data-ending-style/new-tab:rotate-0 group-data-ending-style/new-tab:scale-[1.143]",
  "motion-reduce:transition-none",
);

/**
 * The + at the end of the tabs, as a select: it grows into its menu in place, its + turning into
 * the × of a greyed Close row, with the modules under it. Choosing one opens it in a new tab, in
 * front.
 *
 * The menu sits 4px up and left of its 32px trigger (offset -36, align -4), so the first row's
 * 14px icon (border 1, padding 4, row inset 10 less 2: its centre 20px in) lands on the +'s
 * centre (16px in). It grows from that square (`clip-path` from 4px to 36px) and shrinks back to
 * it; open, the clip stands 32px off so the shadow shows. The + turns 45° into the ×, from 16px
 * (the trigger's) to 14px (a row's).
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
      <Menu popover={{ placement: "bottom start", offset: -36, alignOffset: -4, className: MORPH }}>
        <MenuItem id="close" textValue="Close">
          <IconPlus data-slot="icon" className={SPIN} />
          <MenuLabel className="text-subtle-foreground">Close</MenuLabel>
        </MenuItem>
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
