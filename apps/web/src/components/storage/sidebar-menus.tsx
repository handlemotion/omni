import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  IconArrowUpRight,
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconFolderPlus,
  IconNewDoc,
  IconPlus,
  IconSettings,
  IconSparkle,
  IconTrash,
  IconUpload,
  IconUserAdd,
  IconUsers,
} from "@/components/icons/central";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import {
  useDeleteTeamspace,
  useTeamspaces,
  useTrashNode,
  useUploads,
} from "@/hooks/use-storage.ts";
import {
  driveOf,
  pagePath,
  type DriveRoot,
  type StorageNode,
  type StoragePlace,
} from "@/lib/storage.ts";
import type { Picked } from "@/lib/storage-upload-tree.ts";
import { useCanTrash } from "./file-list.tsx";
import { ShareDialog } from "./share-dialog.tsx";
import { pickFiles, requestNewFolder } from "./folder-context.tsx";
import { SpaceIconDialog } from "./space-icons.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { TeamspaceSettingsDialog } from "./teamspace-dialogs.tsx";

type Expand = { value: boolean; toggle: () => void } | undefined;

/** New folder, New Page and the uploads into `place`; a new folder opens at `filesPath`. */
export function useMakeIn(place: StoragePlace, filesPath: string) {
  const navigate = useNavigate();
  const { href } = useWorkspacePaths();
  const { upload } = useUploads();
  const doc = useNewDoc(place, undefined, (node) => {
    void navigate({ href: href(`${pagePath(driveOf(node), node.id)}`) });
  });
  const send = (files: File[] | Picked) =>
    upload(files, { place, pageAttachment: "parentId" in place }, (name, error) =>
      storageErrorToast(error, `“${name}” was not uploaded`),
    );
  return {
    entries: [
      {
        icon: IconFolderPlus,
        label: "New folder",
        onAction: () => {
          requestNewFolder(place);
          void navigate({ href: href(filesPath) });
        },
      },
      {
        icon: IconNewDoc,
        label: "New Page",
        disabled: doc.isPending,
        onAction: () =>
          doc.mutate(undefined, {
            onError: (error) => storageErrorToast(error, "The page was not created"),
          }),
      },
      { icon: IconUpload, label: "Upload files", onAction: () => pickFiles(send) },
      { icon: IconFolder, label: "Upload folder", onAction: () => pickFiles(send, true) },
    ] satisfies ContextMenuEntry[],
  };
}

const expandEntry = (expand: Expand) =>
  !!expand && {
    icon: expand.value ? IconChevronDown : IconChevronRight,
    label: expand.value ? "Collapse" : "Expand",
    onAction: expand.toggle,
  };

/**
 * A drive's row in the sidebar (a space, Personal, Team): open it, make or upload into it, and,
 * for a space, its settings and, for whoever manages it, its icon and deleting it. Spread `props` on the row; render `dialogs` beside it.
 */
export function useDriveRowMenu(drive: DriveRoot, path: string, expand: Expand, pages: boolean) {
  const make = useMakeIn(drive, path);
  const { teamspaces } = useTeamspaces();
  const teamspace =
    "teamspaceId" in drive ? teamspaces.find((each) => each.id === drive.teamspaceId) : undefined;
  const [dialog, setDialog] = useState<"settings" | "icon" | null>(null);
  const remove = useDeleteTeamspace();
  const navigate = useNavigate();
  const { href, place } = useWorkspacePaths();
  const deleteSpace = (id: string) =>
    remove.mutate(id, {
      onSuccess: () => {
        if (place === path || place.startsWith(`${path}/`)) {
          void navigate({ href: href(pages ? "/pages" : "/files") });
        }
      },
      onError: (error) => storageErrorToast(error, "The space was not deleted"),
    });
  const entries = () =>
    [
      expandEntry(expand),
      "separator",
      ...make.entries.filter((entry) => (entry.label === "New Page") === pages),
      teamspace && "separator",
      teamspace && {
        icon: IconSettings,
        label: "Space settings",
        onAction: () => setDialog("settings"),
      },
      teamspace?.manage && {
        icon: IconSparkle,
        label: "Change icon",
        onAction: () => setDialog("icon"),
      },
      teamspace?.manage && {
        icon: IconTrash,
        label: "Delete space",
        danger: true,
        disabled: remove.isPending,
        onAction: () => deleteSpace(teamspace.id),
      },
    ] satisfies ContextMenuEntry[];
  return {
    props: contextMenuProps(entries),
    dialogs:
      teamspace && dialog === "settings" ? (
        <TeamspaceSettingsDialog teamspace={teamspace} onClose={() => setDialog(null)} />
      ) : teamspace && dialog === "icon" ? (
        <SpaceIconDialog teamspace={teamspace} onClose={() => setDialog(null)} />
      ) : null,
  };
}

export function usePageRowMenu(node: StorageNode, path: string, search: string) {
  const { href, place } = useWorkspacePaths();
  const navigate = useNavigate();
  const [share, setShare] = useState(false);
  const mayTrash = useCanTrash();
  const trash = useTrashNode();
  const make = useMakeIn(
    { parentId: node.id },
    `${path}${search ? `${search}&` : "?"}view=attachments`,
  );
  return {
    props: contextMenuProps(
      () => [
        {
          icon: IconArrowUpRight,
          label: "Open",
          onAction: () => void navigate({ href: href(path + search) }),
        },
        !node.lockedAt && "separator",
        ...(!node.lockedAt ? make.entries : []),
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
                onSuccess: () => {
                  if (place === path)
                    void navigate({ href: href(pagePath(driveOf(node)) + search) });
                },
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

/** The Pages sidebar between its rows: New space, and Browse spaces when there are more to join. */
export function SpacesArea(props: {
  onNewSpace: () => void;
  onBrowse: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div
      className="contents"
      {...contextMenuProps(() => [
        { icon: IconPlus, label: "New space", onAction: props.onNewSpace },
        props.onBrowse && { icon: IconUsers, label: "Browse spaces", onAction: props.onBrowse },
      ])}
    >
      {props.children}
    </div>
  );
}
