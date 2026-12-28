import { IconEllipsis, IconPencil, IconPlus, IconTrash } from "@/components/icons/central";
import { LabelDot } from "@/components/inbox/label-chip";
import {
  SettingsConfirmDialog,
  SettingsRenameDialog,
} from "@/components/settings/kit/settings-stacked-dialog";
import { Button } from "@/components/ui/button";
import {
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuSubMenu,
  MenuTrigger,
} from "@/components/ui/menu";
import { useCreateLabel, useDeleteLabel, useUpdateLabel } from "@/hooks/use-labels.ts";
import { LABEL_COLORS, LABEL_PALETTE, type LabelColor } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";

export type LabelDialog =
  | { kind: "new"; parentId: string | null }
  | { kind: "rename"; label: MailLabel }
  | { kind: "delete"; label: MailLabel };

/** What a label's tab offers: rename, recolor, a label inside it, delete. */
export function LabelMenu(props: { label: MailLabel; onDialog: (dialog: LabelDialog) => void }) {
  const { label, onDialog } = props;
  const update = useUpdateLabel();
  const recolor = (color: LabelColor) => update.mutate({ id: label.id, color });
  return (
    <MenuTrigger>
      <Button
        intent="plain"
        size="sq-xs"
        aria-label={`Actions for ${label.name}`}
        className="-ms-1.5"
      >
        <IconEllipsis />
      </Button>
      <Menu placement="bottom end" aria-label={`Actions for ${label.name}`}>
        <MenuItem textValue="Rename" onAction={() => onDialog({ kind: "rename", label })}>
          <IconPencil data-slot="icon" />
          <MenuLabel>Rename</MenuLabel>
        </MenuItem>
        <MenuSubMenu>
          <MenuItem textValue="Color">
            <LabelDot color={label.color} />
            <MenuLabel>Color</MenuLabel>
          </MenuItem>
          <Menu aria-label="Color">
            {LABEL_COLORS.map((color) => (
              <MenuItem
                key={color}
                textValue={LABEL_PALETTE[color].name}
                onAction={() => recolor(color)}
              >
                <LabelDot color={color} />
                <MenuLabel>{LABEL_PALETTE[color].name}</MenuLabel>
              </MenuItem>
            ))}
          </Menu>
        </MenuSubMenu>
        {!label.parentId && (
          <MenuItem
            textValue="Add label inside"
            onAction={() => onDialog({ kind: "new", parentId: label.id })}
          >
            <IconPlus data-slot="icon" />
            <MenuLabel>Add label inside</MenuLabel>
          </MenuItem>
        )}
        <MenuSeparator />
        <MenuItem
          textValue="Delete"
          intent="danger"
          onAction={() => onDialog({ kind: "delete", label })}
        >
          <IconTrash data-slot="icon" />
          <MenuLabel>Delete</MenuLabel>
        </MenuItem>
      </Menu>
    </MenuTrigger>
  );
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
        title="New label"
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
        title="Rename label"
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
      description="The label comes off every thread. No mail is deleted."
      action="Delete label"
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
