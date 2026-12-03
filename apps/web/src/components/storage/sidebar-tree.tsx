import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { IconArrowUpRight } from "@/components/icons/central";
import { SidebarTreeBones, SidebarTreeRow } from "@/components/shell/sidebar-tree-row";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarSection } from "@/components/ui/sidebar";
import { useSidebarExpanded } from "@/hooks/use-sidebar-expanded.ts";
import { useStorageList } from "@/hooks/use-storage.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { drivePath, type StorageNode } from "@/lib/storage.ts";
import { useDriveSpaceLinks } from "./drive-links.ts";
import { useFavoriteItem } from "./favorite-item.ts";
import { useSeen } from "./file-card.tsx";
import { SidebarGlyph } from "./file-glyph.tsx";
import { useMakeIn, useSpaceRowMenu } from "./sidebar-menus.tsx";

/**
 * A space in Drive's sidebar: its name folds the section, and its folders are the links. The name
 * is not a place of its own.
 */
export function SidebarGroup(props: { teamspaceId: string; label: string }) {
  const { teamspaceId } = props;
  const closed = useSidebarExpanded("drive-groups-closed", `teamspace:${teamspaceId}`);
  const open = { value: !closed.value, toggle: closed.toggle };
  const links = useStorageLinks();
  const { place } = useWorkspacePaths();
  const root = drivePath({ teamspaceId });
  const make = useMakeIn({ teamspaceId }, links.folder({ teamspaceId })).entries;
  const menu = useSpaceRowMenu(teamspaceId, {
    make,
    expand: open,
    here: place === root || place.startsWith(`${root}/`),
    links: useDriveSpaceLinks(),
  });
  const section = useRef<HTMLDivElement>(null);
  const seen = useSeen(section);
  return (
    <SidebarSection ref={section}>
      {menu.dialogs}
      <div {...menu.props}>
        <SidebarTreeRow heading isCurrent={false} depth={0} label={props.label} expand={open} />
      </div>
      {open.value && seen && <FolderRows teamspaceId={teamspaceId} />}
    </SidebarSection>
  );
}

function FolderRows(props: { teamspaceId: string }) {
  const list = useStorageList({ teamspaceId: props.teamspaceId }, { type: "drive" });
  const folders = list.nodes.filter((node) => node.kind === "folder");
  if (list.isPending) return <SidebarTreeBones depth={0} />;
  return folders.map((node) => <FolderRow key={node.id} node={node} />);
}

function FolderRow(props: { node: StorageNode }) {
  const { node } = props;
  const { place } = useWorkspacePaths();
  const links = useStorageLinks();
  const navigate = useNavigate();
  const favorite = useFavoriteItem();
  const drive = { teamspaceId: node.teamspaceId ?? "" };
  const path = drivePath(drive, node.id);
  const to = links.folder(drive, node.id);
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
