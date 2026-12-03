import { Fragment, useCallback, useEffect, useState } from "react";
import {
  IconFolderFilled,
  IconFolderPlusFilled,
  IconPlusFilled,
  IconUploadFilled,
  IconUsersFilled,
} from "@/components/icons/central";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SidebarItemTrigger, SidebarLabel } from "@/components/ui/sidebar";
import { Keys } from "@/components/ui/keys";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { useTeamspaces } from "@/hooks/use-storage.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { ariaKeyShortcuts, keyLabel, SHORTCUTS } from "@/lib/shortcuts.ts";
import { useMakeIn } from "./sidebar-menus.tsx";

/** One of a New menu's items, run by its letter while the menu is open. */
export type Entry = {
  id: string;
  icon: typeof IconPlusFilled;
  label: string;
  key: string;
  run: () => void;
};

function useDriveTarget() {
  const { place } = useWorkspacePaths();
  const { teamspaces } = useTeamspaces();
  const links = useStorageLinks();
  const [, module, kind, space, folder] = place.split("/");
  const first = teamspaces.find((each) => each.role !== null)?.id;
  const teamspaceId =
    module === "files" && kind === "t" && space ? decodeURIComponent(space) : first;
  const folderId = teamspaceId && space && folder ? decodeURIComponent(folder) : undefined;
  return teamspaceId
    ? {
        place: folderId ? { parentId: folderId } : { teamspaceId },
        opensAt: links.folder({ teamspaceId }, folderId),
      }
    : { place: { teamspaceId: "" }, opensAt: "" };
}

function useDriveEntries(onNewSpace: () => void) {
  const target = useDriveTarget();
  const { folder, files, dir } = useMakeIn(target.place, target.opensAt);
  const space = {
    id: "space",
    icon: IconUsersFilled,
    label: "New Space",
    key: "s",
    run: onNewSpace,
  };
  if (!target.opensAt) return [[space]] satisfies Entry[][];
  return [
    [
      {
        id: "folder",
        icon: IconFolderPlusFilled,
        label: "New folder",
        key: "f",
        run: folder.onAction,
      },
    ],
    [
      {
        id: "files",
        icon: IconUploadFilled,
        label: "Upload files",
        key: "u",
        run: files.onAction,
      },
      {
        id: "dir",
        icon: IconFolderFilled,
        label: "Upload folder",
        key: "i",
        run: dir.onAction,
      },
    ],
    [space],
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

/**
 * Drive's New menu (`N`): New folder and the uploads into the folder or space on screen, else the
 * first space, and New Space.
 */
export function DriveNewMenu(props: { onNewSpace: () => void }) {
  return <EntriesMenu shortcut="newInDrive" groups={useDriveEntries(props.onNewSpace)} />;
}

/** A sidebar's New row and its menu, opened by `shortcut`; each item runs by its letter too. */
export function EntriesMenu(props: { shortcut: "newInDrive" | "newInPages"; groups: Entry[][] }) {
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
