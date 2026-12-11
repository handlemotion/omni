import { useLocation } from "@tanstack/react-router";
import { IconComposeFilled } from "@/components/icons/central";
import { SidebarItem, SidebarLabel } from "@/components/ui/sidebar";
import { useComposeHref } from "@/components/compose/compose-pane";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";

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
      <IconComposeFilled className="size-icon" />
      <SidebarLabel>Compose</SidebarLabel>
    </SidebarItem>
  );
}
