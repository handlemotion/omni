import { IconCompose } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";

export function ComposeButton() {
  return (
    <TooltipTrigger>
      <Button
        aria-label="Compose"
        className="gap-x-1.5 ps-2.5 pe-3 max-md:px-2"
        aria-keyshortcuts={ariaKeyShortcuts("compose")}
        onPress={() => openCompose()}
      >
        <IconCompose />
        <span className="max-md:hidden">Compose</span>
      </Button>
      <Tooltip>Compose</Tooltip>
    </TooltipTrigger>
  );
}
