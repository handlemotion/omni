import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { IconNewDoc, IconNewDocFilled, IconUsersFilled } from "@/components/icons/central";
import type { ContextMenuEntry } from "@/components/ui/context-menu";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { pageSpaceOf } from "@/lib/pages.ts";
import { storageDraftsQuery } from "@/lib/storage-find.ts";
import { driveOf, type StorageNode, type StoragePlace } from "@/lib/storage.ts";
import { EntriesMenu, type Entry } from "../storage/new-menu.tsx";
import { storageErrorToast } from "../storage/storage-errors.ts";

function useOpenPage() {
  const navigate = useNavigate();
  const links = useStorageLinks();
  return (node: StorageNode) => void navigate({ href: links.page(driveOf(node), node.id) });
}

/**
 * Makes a page at the top of the space on screen (the open page's, or the one the home shows),
 * else in private Drafts, and opens it.
 */
export function useCreatePage() {
  const { place } = useWorkspacePaths();
  const client = useQueryClient();
  const picked = useSearch({
    strict: false,
    select: (search) => (search as { space?: string }).space,
  });
  const teamspaceId = pageSpaceOf(place) ?? picked;
  const doc = useNewDoc({ space: "personal" }, undefined, useOpenPage());
  const create = async () => {
    try {
      const at = teamspaceId
        ? { teamspaceId }
        : { parentId: (await client.fetchQuery(storageDraftsQuery())).folderId };
      await doc.mutateAsync(at);
    } catch (error) {
      storageErrorToast(error, "The page was not created");
    }
  };
  return { create, pending: doc.isPending };
}

/** New Page in `place` (a space, or a page for a subpage), for a row's menu. */
export function useNewPageEntry(place: StoragePlace) {
  const doc = useNewDoc(place, undefined, useOpenPage());
  return {
    icon: IconNewDoc,
    label: "New Page",
    disabled: doc.isPending,
    onAction: () =>
      doc.mutate(undefined, {
        onError: (error) => storageErrorToast(error, "The page was not created"),
      }),
  } satisfies ContextMenuEntry;
}

/** Pages' New menu (`N`): New Page and New Space. */
export function PagesNewMenu(props: { onNewSpace: () => void }) {
  const page = useCreatePage();
  const groups = [
    [
      {
        id: "page",
        icon: IconNewDocFilled,
        label: "New Page",
        key: "p",
        run: () => void page.create(),
      },
    ],
    [{ id: "space", icon: IconUsersFilled, label: "New Space", key: "s", run: props.onNewSpace }],
  ] satisfies Entry[][];
  return <EntriesMenu shortcut="newInPages" groups={groups} />;
}
