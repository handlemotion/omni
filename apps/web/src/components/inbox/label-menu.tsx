import { useState, type MouseEvent as ReactMouseEvent } from "react";
import { IconPencil, IconPlus, IconTrash } from "@/components/icons/central";
import { labelDotIcon } from "@/components/inbox/label-chip";
import {
  LABEL_GLYPHS,
  LABEL_ICONS,
  labelGlyph,
  LabelIconPicker,
} from "@/components/inbox/label-icon";
import {
  SettingsConfirmDialog,
  SettingsFormDialog,
  SettingsRenameDialog,
} from "@/components/settings/kit/settings-stacked-dialog";
import { openContextMenu, type ContextMenuEntry } from "@/components/ui/context-menu";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextField } from "@/components/ui/text-field";
import { useCreateLabel, useDeleteLabel, useUpdateLabel } from "@/hooks/use-labels.ts";
import { LABEL_COLORS, LABEL_PALETTE, type LabelIcon } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";

export type LabelDialog =
  | { kind: "new"; parentId: string | null }
  | { kind: "rename"; label: MailLabel }
  | { kind: "delete"; label: MailLabel };

/** Opens a view tab's context menu on right-click: rename, change its icon or color, nest, delete. */
export function useOpenLabelMenu(onDialog: (dialog: LabelDialog) => void) {
  const update = useUpdateLabel();
  return (event: ReactMouseEvent, label: MailLabel) => {
    event.preventDefault();
    const entries: ContextMenuEntry[] = [
      {
        icon: IconPencil,
        label: "Rename",
        onAction: () => onDialog({ kind: "rename", label }),
      },
      {
        icon: labelGlyph(label),
        label: "Icon",
        items: LABEL_ICONS.map((icon) => ({
          icon: LABEL_GLYPHS[icon].glyph,
          label: LABEL_GLYPHS[icon].name,
          onAction: () => update.mutate({ id: label.id, icon }),
        })),
      },
      {
        icon: labelDotIcon(label.color),
        label: "Color",
        items: LABEL_COLORS.map((color) => ({
          icon: labelDotIcon(color),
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
  const update = useUpdateLabel();
  const remove = useDeleteLabel();
  if (dialog?.kind === "new") {
    return <NewViewDialog parentId={dialog.parentId} onClose={onClose} />;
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

function NewViewDialog(props: { parentId: string | null; onClose: () => void }) {
  const create = useCreateLabel();
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<LabelIcon>("tag");
  const { parentId } = props;
  return (
    <SettingsFormDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title="New view"
      action="Save"
      disabled={!name.trim()}
      saving={create.isPending}
      onSubmit={() =>
        create.mutate({ name: name.trim(), icon, parentId }, { onSuccess: props.onClose })
      }
    >
      <TextField isRequired autoFocus maxLength={60} value={name} onChange={setName}>
        <Label>Name</Label>
        <Input autoComplete="off" />
      </TextField>
      <LabelIconPicker value={icon} onChange={setIcon} />
    </SettingsFormDialog>
  );
}
