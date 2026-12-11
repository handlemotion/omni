import { IconPencil } from "@/components/icons/central";
import { buttonStyles } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import { useComposeHref } from "@/components/compose/compose-pane";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";

/** Mail's sidebar opens with Compose: it opens new mail on its own page. */
export function ComposeButton() {
  return (
    <Link
      href={useComposeHref()}
      aria-keyshortcuts={ariaKeyShortcuts("compose")}
      className={buttonStyles({ intent: "outline", size: "sm", className: "w-full justify-start" })}
    >
      <IconPencil />
      Compose
    </Link>
  );
}
