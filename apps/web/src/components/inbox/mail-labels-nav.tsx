import { useLocation, useSearch } from "@tanstack/react-router";
import { Fragment, useState } from "react";
import {
  IconChevronRight,
  IconEllipsis,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@/components/icons/central";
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
import { SidebarItem, SidebarLabel, SidebarSection } from "@/components/ui/sidebar";
import { useCreateLabel, useDeleteLabel, useLabels, useUpdateLabel } from "@/hooks/use-labels.ts";
import { useCounts } from "@/hooks/use-mail.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { LABEL_COLORS, LABEL_PALETTE, type LabelColor } from "@/lib/labels.ts";
import type { MailLabel } from "@/lib/types.ts";
import { withMailbox, workspaceHref } from "@/lib/workspaces.ts";

const INDENT_PX = 16;

type Dialog =
  | { kind: "new"; parentId: string | null }
  | { kind: "rename"; label: MailLabel }
  | { kind: "delete"; label: MailLabel };

type LabelSearch = { lane?: string; label?: string; view?: string };

/**
 * The mail sidebar's Labels: the AI labels (Needs reply, Awaiting reply) with their counts, then
 * the member's own, a child under its parent. Each of the member's has a "⋯" menu on hover.
 */
export function MailLabelsNav({ mailbox }: { mailbox: string | undefined }) {
  const labels = useLabels().data ?? [];
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const top = labels.filter((label) => !label.parentId);
  const childrenOf = (id: string) => labels.filter((label) => label.parentId === id);
  const toggle = (id: string) =>
    setCollapsed((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <SidebarSection label="Labels">
      {top.map((label) => {
        const children = childrenOf(label.id);
        const open = !collapsed.has(label.id);
        return (
          <Fragment key={label.id}>
            <LabelRow
              label={label}
              mailbox={mailbox}
              depth={0}
              expand={children.length ? { open, toggle: () => toggle(label.id) } : undefined}
              onDialog={setDialog}
            />
            {open &&
              children.map((child) => (
                <LabelRow
                  key={child.id}
                  label={child}
                  mailbox={mailbox}
                  depth={1}
                  onDialog={setDialog}
                />
              ))}
          </Fragment>
        );
      })}
      <SidebarItem onPress={() => setDialog({ kind: "new", parentId: null })} tooltip="Add label">
        <IconPlus className="size-icon" />
        <SidebarLabel>Add label</SidebarLabel>
      </SidebarItem>
      <LabelDialogs dialog={dialog} onClose={() => setDialog(null)} />
    </SidebarSection>
  );
}

function useIsCurrent(label: MailLabel) {
  const workspace = useWorkspaceSlug();
  const pathname = useLocation({ select: (location) => location.pathname });
  const search = useSearch({ strict: false, select: (s) => s as LabelSearch });
  if (search.view || !pathname.startsWith(workspaceHref(workspace, "/mail/inbox"))) return false;
  return label.kind === "ai" ? search.lane === label.id : search.label === label.id;
}

function LabelRow(props: {
  label: MailLabel;
  mailbox: string | undefined;
  depth: number;
  expand?: { open: boolean; toggle: () => void } | undefined;
  onDialog: (dialog: Dialog) => void;
}) {
  const { label, expand } = props;
  const workspace = useWorkspaceSlug();
  const isCurrent = useIsCurrent(label);
  const place =
    label.kind === "ai" ? `/mail/inbox?lane=${label.id}` : `/mail/inbox?label=${label.id}`;
  const inset = 8 + props.depth * INDENT_PX;
  return (
    <div className="group/label relative">
      <SidebarItem
        href={workspaceHref(workspace, withMailbox(place, props.mailbox))}
        isCurrent={isCurrent}
        tooltip={label.name}
        style={{ paddingInlineStart: inset }}
        className={label.kind === "custom" ? "pe-8" : undefined}
      >
        {({ isCollapsed }) => (
          <>
            <LabelDot
              color={label.color}
              className={expand ? "group-hover/label:opacity-0" : undefined}
            />
            <SidebarLabel>{label.name}</SidebarLabel>
            {label.kind === "ai" && !isCollapsed && (
              <LaneCount lane={label.id} mailbox={props.mailbox} />
            )}
          </>
        )}
      </SidebarItem>
      {expand && (
        <Button
          intent="plain"
          size="sq-xs"
          aria-label={`${expand.open ? "Collapse" : "Expand"} ${label.name}`}
          aria-expanded={expand.open}
          onPress={expand.toggle}
          style={{ insetInlineStart: inset - 4 }}
          className="absolute top-1 opacity-0 group-hover/label:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <IconChevronRight
            className={`size-3.5 transition-transform duration-150 motion-reduce:transition-none ${expand.open ? "rotate-90" : ""}`}
          />
        </Button>
      )}
      {label.kind === "custom" && <LabelMenu label={label} onDialog={props.onDialog} />}
    </div>
  );
}

function LaneCount({ lane, mailbox }: { lane: string; mailbox: string | undefined }) {
  const counts = useCounts().data?.counts ?? [];
  const total = counts
    .filter((c) => !mailbox || c.mailboxId === mailbox)
    .reduce((sum, c) => sum + (c.lanes[lane as keyof typeof c.lanes] ?? 0), 0);
  if (!total) return null;
  return <span className="ms-auto -me-px text-xs text-muted-foreground tabular-nums">{total}</span>;
}

function LabelMenu(props: { label: MailLabel; onDialog: (dialog: Dialog) => void }) {
  const { label, onDialog } = props;
  const update = useUpdateLabel();
  const recolor = (color: LabelColor) => update.mutate({ id: label.id, color });
  return (
    <MenuTrigger>
      <Button
        intent="plain"
        size="sq-xs"
        aria-label={`Actions for ${label.name}`}
        className="absolute end-1 top-1 opacity-0 group-hover/label:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 pointer-coarse:opacity-100"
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

function LabelDialogs({ dialog, onClose }: { dialog: Dialog | null; onClose: () => void }) {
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
      onConfirm={() => dialog && remove.mutate(dialog.label.id, { onSuccess: onClose })}
    />
  );
}
