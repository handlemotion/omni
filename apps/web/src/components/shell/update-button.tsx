import { IconArrowRotateClockwise } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { useDesktopUpdate } from "@/hooks/use-desktop-update.ts";
import { desktop } from "@/lib/desktop.ts";

/** In the desktop app, once an update is downloaded: a blue button that restarts into it. */
export function UpdateButton() {
  const version = useDesktopUpdate();
  if (!version) return null;
  return (
    <Button
      intent="notice"
      size="sm"
      aria-label={`Restart to update to Wok ${version}`}
      onPress={desktop.update.install}
    >
      <IconArrowRotateClockwise data-slot="icon" />
      Restart to update
    </Button>
  );
}
