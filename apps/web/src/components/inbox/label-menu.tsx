import { useState, type MouseEvent as ReactMouseEvent } from "react";
import { IconPencil, IconPlus, IconSparkle, IconTrash } from "@/components/icons/central";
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
} from "@/components/settings/kit/settings-stacked-dialog";
import { openContextMenu, type ContextMenuEntry } from "@/components/ui/context-menu";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextField } from "@/components/ui/text-field";
import { appToast } from "@/components/ui/toast";
import {
  useBackfillLabel,
  useCreateLabel,
  useDeleteLabel,
  useUpdateLabel,
} from "@/hooks/use-labels.ts";
import { LABEL_COLORS, LABEL_PALETTE, type LabelIcon } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";

export type LabelDialog =
  | { kind: "new"; parentId: string | null }
  | { kind: "edit"; label: MailLabel }
  | { kind: "delete"; label: MailLabel };

/** Opens a view's context menu on right-click: edit, icon, color, backfill, nest, delete. */
export function useOpenLabelMenu(onDialog: (dialog: LabelDialog) => void) {
  const update = useUpdateLabel();
  const backfill = useBackfillLabel();
  return (event: ReactMouseEvent, label: MailLabel) => {
    event.preventDefault();
    const entries: ContextMenuEntry[] = [
      {
        icon: IconPencil,
        label: "Edit",
        onAction: () => onDialog({ kind: "edit", label }),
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
      {
        icon: IconSparkle,
        label: "Backfill",
        onAction: () =>
          backfill.mutate(label.id, {
            onSuccess: ({ queued }) =>
              appToast.message(
                queued ? `Backfilling “${label.name}”` : `AI backfill is not configured`,
              ),
            onError: () => appToast.error(`Could not backfill “${label.name}”`),
          }),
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
  const remove = useDeleteLabel();
  if (dialog?.kind === "new") {
    return <NewViewDialog parentId={dialog.parentId} onClose={onClose} />;
  }
  if (dialog?.kind === "edit") {
    return <EditViewDialog key={dialog.label.id} label={dialog.label} onClose={onClose} />;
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
  const [description, setDescription] = useState("");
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
        create.mutate(
          {
            name: name.trim(),
            description: description.trim() || null,
            icon,
            parentId,
          },
          { onSuccess: props.onClose },
        )
      }
    >
      <TextField isRequired autoFocus maxLength={60} value={name} onChange={setName}>
        <Label>Name</Label>
        <Input autoComplete="off" />
      </TextField>
      <TextField maxLength={300} value={description} onChange={setDescription}>
        <Label>Criteria</Label>
        <Input autoComplete="off" />
      </TextField>
      <LabelIconPicker value={icon} onChange={setIcon} />
    </SettingsFormDialog>
  );
}

function EditViewDialog(props: { label: MailLabel; onClose: () => void }) {
  const update = useUpdateLabel();
  const initialDescription = (
    ("description" in props.label ? props.label.description : null) ?? ""
  ).trim();
  const [name, setName] = useState(props.label.name);
  const [description, setDescription] = useState(initialDescription);
  const nextName = name.trim();
  const nextDescription = description.trim();
  const unchanged = nextName === props.label.name && nextDescription === initialDescription;
  return (
    <SettingsFormDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title="Edit view"
      action="Save"
      disabled={!nextName || unchanged}
      saving={update.isPending}
      onSubmit={() =>
        update.mutate(
          {
            id: props.label.id,
            name: nextName,
            description: nextDescription || null,
          },
          { onSuccess: props.onClose },
        )
      }
    >
      <TextField isRequired autoFocus maxLength={60} value={name} onChange={setName}>
        <Label>Name</Label>
        <Input autoComplete="off" />
      </TextField>
      <TextField maxLength={300} value={description} onChange={setDescription}>
        <Label>Criteria</Label>
        <Input autoComplete="off" />
      </TextField>
    </SettingsFormDialog>
  );
}
