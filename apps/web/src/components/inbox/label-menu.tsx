import type { MouseEvent as ReactMouseEvent } from "react";
import { IconPencil, IconPlus, IconTrash } from "@/components/icons/central";
import { LabelDot } from "@/components/inbox/label-chip";
import {
  SettingsConfirmDialog,
  SettingsRenameDialog,
} from "@/components/settings/kit/settings-stacked-dialog";
import { openContextMenu, type ContextMenuEntry } from "@/components/ui/context-menu";
import { useCreateLabel, useDeleteLabel, useUpdateLabel } from "@/hooks/use-labels.ts";
import { LABEL_COLORS, LABEL_PALETTE, type LabelColor } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";

export type LabelDialog =
  | { kind: "new"; parentId: string | null }
  | { kind: "rename"; label: MailLabel }
  | { kind: "delete"; label: MailLabel };

/** Opens a view tab's context menu on right-click: rename, recolor, nest, delete. */
export function useOpenLabelMenu(onDialog: (dialog: LabelDialog) => void) {
  const update = useUpdateLabel();
  return (event: ReactMouseEvent, label: MailLabel) => {
    event.preventDefault();
    const dot = (color: LabelColor) =>
      function Dot({ className }: { className?: string }) {
        return <LabelDot color={color} className={className} />;
      };
    const entries: ContextMenuEntry[] = [
      {
        icon: IconPencil,
        label: "Rename",
        onAction: () => onDialog({ kind: "rename", label }),
      },
      {
        icon: dot(label.color),
        label: "Color",
        items: LABEL_COLORS.map((color) => ({
          icon: dot(color),
          label: LABEL_PALETTE[color].name,
          onAction: () => update.mutate({ id: label.id, color }),
        })),
      },
      !label.parentId && {
        icon: IconPlus,
        label: "Add view inside",
        onAction: () => onDialog({ kind: "new", parentId: label.id }),
      },
      "separator",
      {
        icon: IconTrash,
        label: "Delete",
        danger: true,
        onAction: () => onDialog({ kind: "delete", label }),
      },
    ];
    openContextMenu({ x: event.clientX, y: event.clientY }, entries, {
      label: `Actions for ${label.name}`,
    });
  };
}

/** The dialogs a label opens. `onDeleted` runs once a label is gone. */
export function LabelDialogs({
  dialog,
  onClose,
  onDeleted,
}: {
  dialog: LabelDialog | null;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const create = useCreateLabel();
  const update = useUpdateLabel();
  const remove = useDeleteLabel();
  if (dialog?.kind === "new") {
    return (
      <SettingsRenameDialog
        title="New view"
        label="Name"
        name=""
        maxLength={60}
        saving={create.isPending}
        onClose={onClose}
        onSave={(name) =>
          create.mutate({ name, parentId: dialog.parentId }, { onSuccess: onClose })
        }
      />
    );
  }
  if (dialog?.kind === "rename") {
    return (
      <SettingsRenameDialog
        title="Rename view"
        label="Name"
        name={dialog.label.name}
        maxLength={60}
        saving={update.isPending}
        onClose={onClose}
        onSave={(name) => update.mutate({ id: dialog.label.id, name }, { onSuccess: onClose })}
      />
    );
  }
  return (
    <SettingsConfirmDialog
      isOpen={dialog?.kind === "delete"}
      onOpenChange={(open) => !open && onClose()}
      title={`Delete “${dialog?.label.name ?? ""}”?`}
      description="Its emails stay in your mail."
      action="Delete view"
      saving={remove.isPending}
      onConfirm={() => {
        if (dialog?.kind !== "delete") return;
        const { id } = dialog.label;
        remove.mutate(id, {
          onSuccess: () => {
            onClose();
            onDeleted(id);
          },
        });
      }}
    />
  );
}
