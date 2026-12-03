import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { IconArrowUpRight } from "@/components/icons/central";
import { SidebarTreeBones, SidebarTreeRow } from "@/components/shell/sidebar-tree-row";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarSection } from "@/components/ui/sidebar";
import { useSidebarExpanded } from "@/hooks/use-sidebar-expanded.ts";
import { useStorageList } from "@/hooks/use-storage.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { storagePath, type StorageNode } from "@/lib/storage.ts";
import { useFavoriteItem } from "./favorite-item.ts";
import { useSeen } from "./file-card.tsx";
import { SidebarGlyph } from "./file-glyph.tsx";
import { useDriveRowMenu } from "./sidebar-menus.tsx";

/**
 * A space in Drive's sidebar: its name folds the section, and its folders are the links. The name
 * is not a place of its own.
 */
export function SidebarGroup(props: {
  teamspaceId: string;
  label: string;
  mailbox?: string | undefined;
}) {
  const { teamspaceId } = props;
  const closed = useSidebarExpanded("drive-groups-closed", `teamspace:${teamspaceId}`);
  const open = { value: !closed.value, toggle: closed.toggle };
  const menu = useDriveRowMenu({ teamspaceId }, storagePath({ teamspaceId }), open, false);
  const section = useRef<HTMLDivElement>(null);
  const seen = useSeen(section);
  return (
    <SidebarSection ref={section}>
      {menu.dialogs}
      <div {...menu.props}>
        <SidebarTreeRow heading isCurrent={false} depth={0} label={props.label} expand={open} />
      </div>
      {open.value && seen && <FolderRows teamspaceId={teamspaceId} mailbox={props.mailbox} />}
    </SidebarSection>
  );
}

function FolderRows(props: { teamspaceId: string; mailbox?: string | undefined }) {
  const list = useStorageList({ teamspaceId: props.teamspaceId }, { type: "drive" });
  const folders = list.nodes.filter((node) => node.kind === "folder");
  if (list.isPending) return <SidebarTreeBones depth={0} />;
  return folders.map((node) => <FolderRow key={node.id} node={node} mailbox={props.mailbox} />);
}

function FolderRow(props: { node: StorageNode; mailbox?: string | undefined }) {
  const { node } = props;
  const { href, place } = useWorkspacePaths();
  const navigate = useNavigate();
  const favorite = useFavoriteItem();
  const path = storagePath({ teamspaceId: node.teamspaceId ?? "" }, node.id);
  const to = href(path + (props.mailbox ? `?mailbox=${encodeURIComponent(props.mailbox)}` : ""));
  return (
    <div
      {...contextMenuProps(
        () => [
          { icon: IconArrowUpRight, label: "Open", onAction: () => void navigate({ href: to }) },
          favorite(node),
        ],
        `Actions for ${node.name}`,
      )}
    >
      <SidebarTreeRow
        href={to}
        isCurrent={place === path}
        depth={0}
        icon={<SidebarGlyph kind="folder" className="size-icon" />}
        label={node.name}
      />
    </div>
  );
}
