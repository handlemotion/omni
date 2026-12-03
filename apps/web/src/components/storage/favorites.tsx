import { fileType } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import { IconArrowUpRight } from "@/components/icons/central";
import { contextMenuProps } from "@/components/ui/context-menu";
import { SidebarItem, SidebarLabel, SidebarSection } from "@/components/ui/sidebar";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { useFavorites } from "@/hooks/use-storage-favorites.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { driveOf, drivePath, type StorageNode } from "@/lib/storage.ts";
import { SidebarGlyph } from "./file-glyph.tsx";
import { useFavoriteItem } from "./favorite-item.ts";

/** Drive's sidebar: the member's Favorites, each opening where it lives. */
export function FavoritesSection() {
  const { nodes } = useFavorites();
  const links = useStorageLinks();
  if (!nodes.length) return null;
  return (
    <SidebarSection label="Favorites">
      {nodes.map((node) => (
        <FavoriteRow key={node.id} node={node} href={links.node(node)} />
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
  const here = node.kind === "folder" && place === drivePath(driveOf(node), node.id);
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
