import { useLocation } from "@tanstack/react-router";
import { IconCompose } from "@/components/icons/central";
import { SidebarItem, SidebarLabel } from "@/components/ui/sidebar";
import { useComposeHref } from "@/components/compose/compose-pane";
import { Keys } from "@/components/ui/keys";
import { ariaKeyShortcuts, keyLabel, SHORTCUTS } from "@/lib/shortcuts.ts";

/** Mail's sidebar opens with Compose, a row like the rest: it opens new mail on its own page. */
export function ComposeButton() {
  const href = useComposeHref();
  const open = useLocation({ select: (location) => location.pathname.endsWith("/mail/compose") });
  return (
    <SidebarItem
      href={href}
      isCurrent={open}
      tooltip="Compose"
      aria-keyshortcuts={ariaKeyShortcuts("compose")}
    >
      <IconCompose className="size-icon" />
      <SidebarLabel>Compose</SidebarLabel>
      <Keys
        aria-hidden
        keys={keyLabel(SHORTCUTS.compose.keys[0][0])}
        className="ms-auto shrink-0"
      />
    </SidebarItem>
  );
}
