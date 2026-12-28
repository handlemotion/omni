import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { IconCompose, IconPlus } from "@/components/icons/central";
import { LabelDialogs, useOpenLabelMenu, type LabelDialog } from "@/components/inbox/label-menu";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";
import { useMailViews, type View } from "./mail-views";
import { SidebarAction, SidebarRow } from "./sidebar-row";

/**
 * Compose and Mail's views as rows in the sidebar, then the member's own under Views, ending in
 * New view; a right-click on one of their own opens its menu.
 */
export function MailNav() {
  const workspace = useWorkspaceSlug();
  const navigate = useNavigate();
  const { views, own, current } = useMailViews();
  const [dialog, setDialog] = useState<LabelDialog | null>(null);
  const openLabelMenu = useOpenLabelMenu(setDialog);
  const newView = () => setDialog({ kind: "new", parentId: null });
  useShortcut("newView", newView);
  const row = ({ label, ...view }: View) => (
    <SidebarRow
      key={view.id}
      href={workspaceHref(workspace, view.place)}
      icon={<view.icon />}
      name={view.name}
      count={view.count}
      isCurrent={view.id === current}
      onContextMenu={label ? (event) => openLabelMenu(event, label) : undefined}
    />
  );
  return (
    <nav aria-label="Mail" className="flex flex-col gap-0.5 pt-1">
      <SidebarAction
        icon={<IconCompose />}
        name="Compose"
        shortcut="compose"
        onPress={() => openCompose()}
      />
      {views.map(row)}
      <h2 className="mt-2.5 flex h-8 shrink-0 items-center px-2.5 text-xs font-medium text-muted-foreground">
        Views
      </h2>
      {own.map(row)}
      <SidebarAction icon={<IconPlus />} name="New view" shortcut="newView" onPress={newView} />
      <LabelDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onDeleted={(id) => {
          if (id === current) void navigate({ href: workspaceHref(workspace, "/mail/inbox") });
        }}
      />
    </nav>
  );
}
