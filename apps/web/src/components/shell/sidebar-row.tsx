import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Link } from "@/components/ui/link";
import { ariaKeyShortcuts, keyLabel, SHORTCUTS, type ShortcutId } from "@/lib/shortcuts.ts";

const ROW =
  "flex h-8 w-full items-center justify-start gap-2.5 rounded-[10px] ps-2.5 pe-2 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px] *:[svg]:size-4 *:[svg]:shrink-0 *:[svg]:text-subtle-foreground hover:*:[svg]:text-foreground";

/** A page in the sidebar: its icon and name, filled while it is the one on screen. */
export function SidebarRow(props: {
  href: string;
  icon: ReactNode;
  name: string;
  count?: number | undefined;
  isCurrent: boolean;
  onContextMenu?: ComponentProps<"div">["onContextMenu"];
}) {
  return (
    <div
      onContextMenu={props.onContextMenu}
      className={`rounded-[10px] ${props.isCurrent ? "bg-accent" : "hover:bg-hover"}`}
    >
      <Link
        href={props.href}
        aria-current={props.isCurrent ? "page" : undefined}
        className={`${ROW} aria-[current=page]:text-foreground aria-[current=page]:*:[svg]:text-foreground`}
      >
        {props.icon}
        <span className="truncate">{props.name}</span>
        {!!props.count && (
          <span className="ms-auto min-w-4.5 text-center text-subtle-foreground tabular-nums">
            {props.count > 99 ? "99+" : props.count}
          </span>
        )}
      </Link>
    </div>
  );
}

/** An action among the sidebar's rows, with the key that runs it at its end. */
export function SidebarAction(props: {
  icon: ReactNode;
  name: string;
  shortcut: ShortcutId;
  onPress: () => void;
}) {
  return (
    <Button
      intent="plain"
      aria-label={props.name}
      aria-keyshortcuts={ariaKeyShortcuts(props.shortcut)}
      className={`${ROW} hover:[--btn-overlay:var(--hover)]`}
      onPress={props.onPress}
    >
      {props.icon}
      <span className="truncate">{props.name}</span>
      <Kbd aria-hidden className="ms-auto">
        {keyLabel(SHORTCUTS[props.shortcut].keys[0]?.[0] ?? "")}
      </Kbd>
    </Button>
  );
}
