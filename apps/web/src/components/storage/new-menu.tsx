import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useState } from "react";
import {
  IconFolderFilled,
  IconFolderPlusFilled,
  IconNewDocFilled,
  IconPlusFilled,
  IconUploadFilled,
  IconUsersFilled,
} from "@/components/icons/central";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SidebarItemTrigger, SidebarLabel } from "@/components/ui/sidebar";
import { Keys } from "@/components/ui/keys";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { useTeamspaces } from "@/hooks/use-storage.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { ariaKeyShortcuts, keyLabel, SHORTCUTS } from "@/lib/shortcuts.ts";
import { storageDraftsQuery } from "@/lib/storage-find.ts";
import { driveOf, pagePath, storagePath, type StorageNode } from "@/lib/storage.ts";
import { useMakeIn } from "./sidebar-menus.tsx";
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

type Entry = {
  id: string;
  icon: typeof IconPlusFilled;
  label: string;
  key: string;
  run: () => void;
};

function useDriveTarget() {
  const { place } = useWorkspacePaths();
  const { teamspaces } = useTeamspaces();
  const [, module, kind, space, folder] = place.split("/");
  const first = teamspaces.find((each) => each.role !== null)?.id;
  const teamspaceId =
    module === "files" && kind === "t" && space ? decodeURIComponent(space) : first;
  const folderId = teamspaceId && space && folder ? decodeURIComponent(folder) : undefined;
  return teamspaceId
    ? {
        place: folderId ? { parentId: folderId } : { teamspaceId },
        path: storagePath({ teamspaceId }, folderId),
      }
    : { place: { teamspaceId: "" }, path: "" };
}

function useDriveEntries(onNewSpace: () => void) {
  const target = useDriveTarget();
  const make = useMakeIn(target.place, target.path);
  const action = (label: string) => make.entries.find((entry) => entry.label === label)!.onAction;
  const space = {
    id: "space",
    icon: IconUsersFilled,
    label: "New Space",
    key: "s",
    run: onNewSpace,
  };
  if (!target.path) return [[space]] satisfies Entry[][];
  return [
    [
      {
        id: "folder",
        icon: IconFolderPlusFilled,
        label: "New folder",
        key: "f",
        run: action("New folder"),
      },
    ],
    [
      {
        id: "files",
        icon: IconUploadFilled,
        label: "Upload files",
        key: "u",
        run: action("Upload files"),
      },
      {
        id: "dir",
        icon: IconFolderFilled,
        label: "Upload folder",
        key: "i",
        run: action("Upload folder"),
      },
    ],
    [space],
  ] satisfies Entry[][];
}

function usePagesEntries(onNewSpace: () => void) {
  const page = useCreatePage();
  return [
    [
      {
        id: "page",
        icon: IconNewDocFilled,
        label: "New Page",
        key: "p",
        run: () => void page.create(),
      },
    ],
    [{ id: "space", icon: IconUsersFilled, label: "New Space", key: "s", run: onNewSpace }],
  ] satisfies Entry[][];
}

function useEntryKeys(open: boolean, entries: Entry[], close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const entry = entries.find((each) => each.key === event.key.toLowerCase());
      if (!entry) return;
      event.preventDefault();
      event.stopPropagation();
      close();
      entry.run();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, entries, close]);
}

export function NewMenu(props: { onNewSpace: () => void; pages: boolean }) {
  return props.pages ? (
    <PagesNewMenu onNewSpace={props.onNewSpace} />
  ) : (
    <DriveNewMenu onNewSpace={props.onNewSpace} />
  );
}

function DriveNewMenu(props: { onNewSpace: () => void }) {
  return <EntriesMenu shortcut="newInDrive" groups={useDriveEntries(props.onNewSpace)} />;
}

function PagesNewMenu(props: { onNewSpace: () => void }) {
  return <EntriesMenu shortcut="newInPages" groups={usePagesEntries(props.onNewSpace)} />;
}

function EntriesMenu(props: { shortcut: "newInDrive" | "newInPages"; groups: Entry[][] }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useShortcut(props.shortcut, () => setOpen(true));
  const entries = props.groups.flat();
  useEntryKeys(open, entries, close);
  return (
    <MenuTrigger isOpen={open} onOpenChange={setOpen}>
      <SidebarItemTrigger aria-label="New" aria-keyshortcuts={ariaKeyShortcuts(props.shortcut)}>
        <IconPlusFilled className="size-icon" />
        <SidebarLabel>New</SidebarLabel>
        <Keys
          aria-hidden
          keys={keyLabel(SHORTCUTS[props.shortcut].keys[0][0])}
          className="ms-auto shrink-0"
        />
      </SidebarItemTrigger>
      <Menu
        placement="bottom start"
        aria-label="New"
        popover={{ className: "w-(--anchor-width) max-w-none min-w-0", collisionPadding: 8 }}
      >
        {props.groups.map((group, index) => (
          <Fragment key={group[0]!.id}>
            {index > 0 && <MenuSeparator />}
            {group.map((entry) => (
              <MenuItem
                key={entry.id}
                id={entry.id}
                textValue={entry.label}
                onAction={entry.run}
                aria-keyshortcuts={entry.key.toUpperCase()}
              >
                <entry.icon data-slot="icon" />
                <MenuLabel>{entry.label}</MenuLabel>
                <Keys
                  keys={[entry.key.toUpperCase()]}
                  className="absolute inset-e-2.5 top-1/2 -translate-y-1/2"
                />
              </MenuItem>
            ))}
          </Fragment>
        ))}
      </Menu>
    </MenuTrigger>
  );
}
