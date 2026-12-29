import { IconBadge } from "@handlemotion/settingskit";
import { cn } from "cn";
import { createContext, useRef, type ComponentType, type ReactNode, type RefObject } from "react";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";

/**
 * Where a row's "⋯" (`SettingsRowMenu`) leaves its items, so a right-click anywhere on the row
 * opens the same menu at the pointer.
 */
export const SettingsRowMenuSlot = createContext<RefObject<{
  label: string;
  items: readonly ContextMenuEntry[];
} | null> | null>(null);

export type SettingsRowIcon = ComponentType<{ className?: string }>;

export const settingsRowClassName = "sk-row w-full min-w-0 py-2 text-start";

/** For rows that lead with a 32px avatar or SettingsKit icon badge. */
export const settingsRowAvatarClassName = "sk-row--rich";

/** SettingsKit's 32px icon badge slot, matching the 32px avatar width. */
export const settingsRowIconSlotClassName = "sk-icon-badge";

/** An 16px filled icon centred inside the 32px SettingsKit badge. */
export const settingsRowIconClassName = "size-4";

/** For rows whose right side is text or a glyph rather than a control. */
export const settingsRowTextEndClassName = "pe-3.5";

export const settingsRowLabelClassName = "sk-row-label";

export const settingsRowDescriptionClassName = "sk-row-description";

/** Hover and focus fill for rows that are themselves a target. */
export const settingsRowInteractiveClassName =
  "sk-row--interactive cursor-default outline-hidden focus-visible:bg-hover";

/** A row's leading icon badge or avatar, title, badge, description, and footer. */
export function SettingsRowText({
  avatar,
  badge,
  description,
  footer,
  hint,
  htmlFor,
  icon: Icon,
  label,
}: {
  /** A person's picture in place of the icon. */
  avatar?: ReactNode;
  badge?: ReactNode;
  /** A short muted qualifier after the label, in parentheses: a code, "you". */
  hint?: ReactNode;
  description?: ReactNode;
  /** A line below the description, such as a help link. */
  footer?: ReactNode;
  htmlFor?: string;
  icon?: SettingsRowIcon;
  label: ReactNode;
}) {
  const title = (
    <span className="sk-row-title-line">
      <span className={settingsRowLabelClassName}>
        {label}
        {hint && <span className="text-muted-foreground"> ({hint})</span>}
      </span>
      {badge}
    </span>
  );
  return (
    <div className="sk-row-lead">
      {avatar ? (
        <span className="flex shrink-0 items-center">{avatar}</span>
      ) : Icon ? (
        <IconBadge>
          <Icon className={settingsRowIconClassName} />
        </IconBadge>
      ) : null}
      <div className="sk-row-copy">
        {htmlFor ? (
          <label className="cursor-default" htmlFor={htmlFor}>
            {title}
          </label>
        ) : (
          title
        )}
        {description && <p className={settingsRowDescriptionClassName}>{description}</p>}
        {footer && <div className="mt-1">{footer}</div>}
      </div>
    </div>
  );
}

/**
 * A SettingsKit-styled row with Wok's right-click context menu wiring.
 */
export function SettingsRow({
  className,
  control,
  ...text
}: Parameters<typeof SettingsRowText>[0] & { className?: string; control?: ReactNode }) {
  const menu = useRef<{ label: string; items: readonly ContextMenuEntry[] } | null>(null);
  const rich = Boolean(text.avatar || text.icon || text.description);
  return (
    <div
      data-slot="settings-row"
      className={cn(settingsRowClassName, rich && "sk-row--rich", className)}
      {...contextMenuProps(() => (menu.current ? [...menu.current.items] : null))}
    >
      <SettingsRowText {...text} />
      {control && (
        <SettingsRowMenuSlot.Provider value={menu}>
          <div className="sk-row-trailing">{control}</div>
        </SettingsRowMenuSlot.Provider>
      )}
    </div>
  );
}
