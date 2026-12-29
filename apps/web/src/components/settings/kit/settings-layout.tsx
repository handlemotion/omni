import { SettingsCard, SettingsIsland } from "@handlemotion/settingskit";
import { Button } from "@ui-sdk/react/button";
import { cn } from "cn";
import type { ReactNode } from "react";
import { IconInfo } from "@/components/icons/central";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { SettingsIllustration } from "./settings-illustrations";

/** The anchor of a section, from its title; settings search names sections by it. */
export function settingsSectionId(title: string) {
  return `settings-${title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-|-$/gu, "")}`;
}

export function SettingsPageHeader({
  actions,
  avatar,
  title,
}: {
  actions?: ReactNode;
  /** The picture of what the page is about, before the title. */
  avatar?: ReactNode;
  title: string;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-1 pb-5">
      <div className="flex min-w-0 items-center gap-3">
        {avatar}
        <h2 className="truncate text-lg font-medium text-foreground">{title}</h2>
      </div>
      {actions}
    </header>
  );
}

/** The page's stack of islands, using SettingsKit's 20px vertical rhythm. */
export function SettingsSections({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("sk-stack", className)}>{children}</div>;
}

/** A titled set of islands; a section can hold more than one island. */
export function SettingsSection({
  actions,
  children,
  description,
  info,
  title,
}: {
  /** Controls that act on the whole section, on the title's line. */
  actions?: ReactNode;
  children: ReactNode;
  description?: ReactNode;
  /** A short explanation behind an info icon next to the title. */
  info?: string;
  title: string;
}) {
  return (
    <section className="sk-section min-w-0 scroll-mt-6" id={settingsSectionId(title)}>
      <div className="sk-section-header min-h-6">
        <div className="min-w-0">
          <h3 className="sk-section-title flex items-center gap-1.5">
            {title}
            {info && (
              <TooltipTrigger delay={300}>
                <Button
                  aria-label={info}
                  className="inline-flex rounded-full text-subtle-foreground outline-hidden hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <IconInfo className="size-3.5" />
                </Button>
                <Tooltip>{info}</Tooltip>
              </TooltipTrigger>
            )}
          </h3>
          {description && <p className="sk-section-footer mt-0.5 px-0">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">{children}</div>
    </section>
  );
}

/** A SettingsKit island card of rows with automatic hairline dividers. */
export function SettingsGroup({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <SettingsIsland className={cn("min-w-0", className)}>{children}</SettingsIsland>;
}

/** Free content inside an island: a note, an error, a table. */
export function SettingsGroupBody({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-3.5 py-3 text-xs/4 text-muted-foreground", className)}>{children}</div>
  );
}

/**
 * A section with nothing to show, in place of its island: the same SettingsKit card, always 240px
 * tall, so no section disappears and every empty one reads alike.
 */
export function SettingsEmptyState({
  action,
  description,
  title,
  variant = "empty",
}: {
  /** One button that fills it: "Add a passkey". Never on `restricted`. */
  action?: ReactNode;
  /** One line, only when there is no action: a card with a button says it with the title alone. */
  description?: string;
  title: string;
  variant?: "empty" | "restricted";
}) {
  return (
    <SettingsCard>
      <div
        data-slot="settings-empty-state"
        data-variant={variant}
        className="flex min-h-60 w-full flex-col items-center justify-center px-6 py-8 text-center"
      >
        <SettingsIllustration name={variant === "restricted" ? "lock" : "tray"} className="mb-4" />
        <p className="text-sm/4 text-pretty text-foreground">{title}</p>
        {description && !(action && variant === "empty") && (
          <p className="mt-1 max-w-90 text-xs/4 text-pretty text-muted-foreground">{description}</p>
        )}
        {action && variant === "empty" && <div className="mt-4">{action}</div>}
      </div>
    </SettingsCard>
  );
}
