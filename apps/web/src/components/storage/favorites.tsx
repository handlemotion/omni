import { fileType } from "@omni/client";
import { isOmniDoc } from "@omni/docs/file";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { IconArrowUpRight } from "@/components/icons/central";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarItem, SidebarLabel, SidebarSection } from "@/components/ui/sidebar";
import { useStorageHref } from "@/hooks/use-storage-href.ts";
import { useFavorites } from "@/hooks/use-storage-favorites.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { driveOf, storagePath, type StorageNode } from "@/lib/storage.ts";
import { SidebarGlyph } from "./file-glyph.tsx";
import { useFavoriteItem } from "./favorite-item.ts";

/** Where an item opens: a folder its listing, a page its editor, a file its folder, previewing it. */
export function useNodeHref() {
  const href = useStorageHref();
  const pageHref = useStorageHref(true);
  return useCallback(
    (node: StorageNode) => {
      if (isOmniDoc(node.mimeType)) return pageHref(driveOf(node), node.id);
      if (node.kind === "folder") return href(driveOf(node), node.id);
      const folder = href(driveOf(node), node.parentId ?? undefined);
      return `${folder}${folder.includes("?") ? "&" : "?"}file=${encodeURIComponent(node.id)}`;
    },
    [href, pageHref],
  );
}

/** Drive's sidebar: the member's Favorites, each opening where it lives. */
export function FavoritesSection() {
  const { nodes } = useFavorites();
  const href = useNodeHref();
  if (!nodes.length) return null;
  return (
    <SidebarSection label="Favorites">
      {nodes.map((node) => (
        <FavoriteRow key={node.id} node={node} href={href(node)} />
      ))}
    </SidebarSection>
  );
}

function FavoriteRow(props: { node: StorageNode; href: string }) {
  const { node } = props;
  const navigate = useNavigate();
  const { place } = useWorkspacePaths();
  const favorite = useFavoriteItem();
  const kind = node.kind === "folder" ? "folder" : fileType(node.name, node.mimeType).kind;
  const here = node.kind === "folder" && place === storagePath(driveOf(node), node.id);
  return (
    <div
      {...contextMenuProps(
        () => [
          {
            icon: IconArrowUpRight,
            label: "Open",
            onAction: () => void navigate({ href: props.href }),
          },
          favorite(node),
        ],
        `Actions for ${node.name}`,
      )}
    >
      <SidebarItem href={props.href} isCurrent={here} tooltip={node.name}>
        <SidebarGlyph kind={kind} className="size-icon" />
        <SidebarLabel>{node.name}</SidebarLabel>
      </SidebarItem>
    </div>
  );
}
