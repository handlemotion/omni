import { IconBadge } from "@handlemotion/settingskit";
import { cn } from "cn";
import { Button } from "react-aria-components/Button";
import { IconPlus } from "@/components/icons/central";
import {
  settingsRowClassName,
  settingsRowIconClassName,
  settingsRowInteractiveClassName,
  settingsRowTextEndClassName,
} from "./settings-row";

/** A row that adds something to its island: "+ Add a passkey". */
export function SettingsAddRow({
  disabled,
  label,
  loading,
  onPress,
}: {
  disabled?: boolean;
  label: string;
  loading?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      className={cn(
        settingsRowClassName,
        settingsRowTextEndClassName,
        settingsRowInteractiveClassName,
        "min-h-12 justify-start gap-3 text-sm/4 text-muted-foreground hover:text-foreground disabled:opacity-50 pending:opacity-50",
      )}
      isDisabled={disabled}
      isPending={loading}
      onPress={onPress}
    >
      <div className="sk-row-lead">
        <IconBadge>
          <IconPlus className={settingsRowIconClassName} />
        </IconBadge>
        <span className={cn("sk-row-label text-muted-foreground", loading && "shimmer")}>
          {label}
        </span>
      </div>
    </Button>
  );
}
