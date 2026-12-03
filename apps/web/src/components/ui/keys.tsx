import type { ComponentType, ReactNode } from "react";
import { IconCmd, IconOptionKey, IconShift } from "@/components/icons/central";
import { Kbd, KbdGroup } from "./kbd";

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const icon = (Icon: ComponentType<{ className?: string }>, name: string) => (
  <>
    <Icon />
    <span className="sr-only">{name}</span>
  </>
);

const NAMES: Record<string, ReactNode> = {
  mod: MAC ? icon(IconCmd, "Command") : "Ctrl",
  shift: icon(IconShift, "Shift"),
  alt: icon(IconOptionKey, MAC ? "Option" : "Alt"),
};

const ORDER = MAC ? ["shift", "alt", "mod"] : ["mod", "shift", "alt"];
const rank = (key: string) => (ORDER.includes(key) ? ORDER.indexOf(key) : ORDER.length);

/**
 * A keyboard shortcut as the platform writes it, one `Kbd` per key (from dorks' `Keys`):
 * `<Keys keys={["mod", "shift", "E"]} />` is ⇧ ⌘ E on a Mac and Ctrl ⇧ E elsewhere.
 */
export function Keys({
  keys,
  className,
  ...props
}: { keys: string[]; className?: string } & Omit<React.ComponentProps<"kbd">, "children">) {
  return (
    <KbdGroup className={className} {...props}>
      {keys
        .toSorted((a, b) => rank(a) - rank(b))
        .map((key) => (
          <Kbd key={key}>{NAMES[key] ?? key}</Kbd>
        ))}
    </KbdGroup>
  );
}
