import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { IconNewDoc, IconPlus, IconUsers } from "@/components/icons/central";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SidebarItemTrigger, SidebarLabel } from "@/components/ui/sidebar";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { ariaKeyShortcuts, keyLabel, SHORTCUTS } from "@/lib/shortcuts.ts";
import { storageDraftsQuery } from "@/lib/storage-find.ts";
import { driveOf, pagePath, type StorageNode } from "@/lib/storage.ts";
import { storageErrorToast } from "./storage-errors.ts";

export const DRAFTS_PATH = "/pages/drafts";

/**
 * The Pages sidebar makes a page at the top of the current space (the open page's, or the one
 * the home shows) or in private Drafts.
 */
export function useCreatePage() {
  const navigate = useNavigate();
  const { href, place } = useWorkspacePaths();
  const client = useQueryClient();
  const { mailbox, space } = useSearch({
    strict: false,
    select: (search) => search as { mailbox?: string; space?: string },
  });
  const [, module, kind, inPath] = place.split("/");
  const teamspace = module === "pages" && kind === "t" ? inPath : space;
  const open = (node: StorageNode) =>
    void navigate({
      href: href(
        pagePath(driveOf(node), node.id) +
          (mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : ""),
      ),
    });
  const doc = useNewDoc({ space: "personal" }, undefined, open);
  const create = async () => {
    try {
      const at =
        module === "pages" && teamspace
          ? { teamspaceId: decodeURIComponent(teamspace) }
          : { parentId: (await client.fetchQuery(storageDraftsQuery())).folderId };
      await doc.mutateAsync(at);
    } catch (error) {
      storageErrorToast(error, "The page was not created");
    }
  };
  return { create, pending: doc.isPending };
}

export function NewMenu(props: { onNewSpace: () => void; pages: boolean }) {
  const page = useCreatePage();
  const [open, setOpen] = useState(false);
  const shortcut = props.pages ? "newInPages" : "newInDrive";
  useShortcut(shortcut, () => setOpen(true));
  return (
    <MenuTrigger isOpen={open} onOpenChange={setOpen}>
      <SidebarItemTrigger aria-label="New" aria-keyshortcuts={ariaKeyShortcuts(shortcut)}>
        <IconPlus />
        <SidebarLabel>New</SidebarLabel>
        <span aria-hidden className="ms-auto shrink-0 text-xs text-subtle-foreground">
          {keyLabel(SHORTCUTS[shortcut].keys[0][0]).join("")}
        </span>
      </SidebarItemTrigger>
      <Menu placement="bottom start" aria-label="New" popover={{ className: "min-w-56" }}>
        {props.pages && (
          <MenuItem
            id="page"
            textValue="New Page"
            isDisabled={page.pending}
            onAction={() => void page.create()}
          >
            <IconNewDoc data-slot="icon" />
            <MenuLabel>New Page</MenuLabel>
          </MenuItem>
        )}
        {props.pages && <MenuSeparator />}
        <MenuItem id="space" textValue="New Space" onAction={props.onNewSpace}>
          <IconUsers data-slot="icon" />
          <MenuLabel>New Space</MenuLabel>
        </MenuItem>
      </Menu>
    </MenuTrigger>
  );
}
