import { useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import {
  IconChevronDown,
  IconChevronRight,
  IconFolder,
  IconFolderPlus,
  IconPlus,
  IconSettings,
  IconSparkle,
  IconTrash,
  IconUpload,
  IconUsers,
} from "@/components/icons/central";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { useDeleteTeamspace, useTeamspaces, useUploads } from "@/hooks/use-storage.ts";
import type { StoragePlace } from "@/lib/storage.ts";
import type { Picked } from "@/lib/storage-upload-tree.ts";
import { pickFiles, requestNewFolder } from "./folder-context.tsx";
import { SpaceIconDialog } from "./space-icons.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { TeamspaceSettingsDialog, type SpaceLinks } from "./teamspace-dialogs.tsx";

type Expand = { value: boolean; toggle: () => void } | undefined;

/** New folder and the uploads into `place`; a new folder is named where `place` shows (`opensAt`). */
export function useMakeIn(place: StoragePlace, opensAt: string) {
  const navigate = useNavigate();
  const { upload } = useUploads();
  const send = (files: File[] | Picked) =>
    upload(files, { place, pageAttachment: "parentId" in place }, (name, error) =>
      storageErrorToast(error, `“${name}” was not uploaded`),
    );
  const folder = {
    icon: IconFolderPlus,
    label: "New folder",
    onAction: () => {
      requestNewFolder(place);
      void navigate({ href: opensAt });
    },
  } satisfies ContextMenuEntry;
  const files = { icon: IconUpload, label: "Upload files", onAction: () => pickFiles(send) };
  const dir = { icon: IconFolder, label: "Upload folder", onAction: () => pickFiles(send, true) };
  return { folder, files, dir, entries: [folder, files, dir] satisfies ContextMenuEntry[] };
}

const expandEntry = (expand: Expand) =>
  !!expand && {
    icon: expand.value ? IconChevronDown : IconChevronRight,
    label: expand.value ? "Collapse" : "Expand",
    onAction: expand.toggle,
  };

/**
 * A space's row in a sidebar: fold it (`expand`), the module's ways to make things in it
 * (`make`), its settings and, for whoever manages it, its icon and deleting it. Deleting the
 * space on screen (`here`) goes to the module's home. Spread `props` on the row; render
 * `dialogs` beside it.
 */
export function useSpaceRowMenu(
  teamspaceId: string,
  options: { make: ContextMenuEntry[]; expand?: Expand; here: boolean; links: SpaceLinks },
) {
  const { teamspaces } = useTeamspaces();
  const teamspace = teamspaces.find((each) => each.id === teamspaceId);
  const [dialog, setDialog] = useState<"settings" | "icon" | null>(null);
  const remove = useDeleteTeamspace();
  const navigate = useNavigate();
  const deleteSpace = (id: string) =>
    remove.mutate(id, {
      onSuccess: () => {
        if (options.here) void navigate({ href: options.links.home });
      },
      onError: (error) => storageErrorToast(error, "The space was not deleted"),
    });
  const entries = () =>
    [
      expandEntry(options.expand),
      "separator",
      ...options.make,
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
        <TeamspaceSettingsDialog
          teamspace={teamspace}
          home={options.links.home}
          onClose={() => setDialog(null)}
        />
      ) : teamspace && dialog === "icon" ? (
        <SpaceIconDialog teamspace={teamspace} onClose={() => setDialog(null)} />
      ) : null,
  };
}

/** A sidebar between its rows: New space, and Browse spaces when there are more to join. */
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
