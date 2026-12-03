import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { IconArrowUpRight, IconTrash, IconUserAdd } from "@/components/icons/central";
import { contextMenuProps } from "@/components/ui/context-menu";
import { useTrashNode } from "@/hooks/use-storage.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { driveOf, type StorageNode } from "@/lib/storage.ts";
import { useCanTrash } from "../storage/file-list.tsx";
import { ShareDialog } from "../storage/share-dialog.tsx";
import { useMakeIn } from "../storage/sidebar-menus.tsx";
import { storageErrorToast } from "../storage/storage-errors.ts";
import { useNewPageEntry } from "./new-page.tsx";

const withView = (href: string, view: string) =>
  `${href}${href.includes("?") ? "&" : "?"}view=${view}`;

/**
 * A page card's menu: open it, make a folder, a subpage or uploads under it, share it, and move
 * it to Trash. Spread `props` on the card; render `dialogs` beside it.
 */
export function usePageRowMenu(node: StorageNode) {
  const links = useStorageLinks();
  const href = links.page(driveOf(node), node.id);
  const navigate = useNavigate();
  const [share, setShare] = useState(false);
  const mayTrash = useCanTrash();
  const trash = useTrashNode();
  const place = { parentId: node.id };
  const { folder, files, dir } = useMakeIn(place, withView(href, "attachments"));
  const make = [folder, useNewPageEntry(place), files, dir];
  return {
    props: contextMenuProps(
      () => [
        {
          icon: IconArrowUpRight,
          label: "Open",
          onAction: () => void navigate({ href }),
        },
        !node.lockedAt && "separator",
        ...(!node.lockedAt ? make : []),
        "separator",
        { icon: IconUserAdd, label: "Share", onAction: () => setShare(true) },
        mayTrash(node) && {
          icon: IconTrash,
          label: "Move to trash",
          danger: true,
          onAction: () =>
            trash.mutate(
              { id: node.id },
              {
                onError: (error) => storageErrorToast(error, "It was not moved to Trash"),
              },
            ),
        },
      ],
      `Actions for ${node.name}`,
    ),
    dialogs: share && <ShareDialog node={node} onClose={() => setShare(false)} />,
  };
}
