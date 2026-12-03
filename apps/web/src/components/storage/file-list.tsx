import { fileType } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import {
  IconClock3,
  IconComment,
  IconSignature,
  IconDownload,
  IconFilePdf,
  IconFileText,
  IconFolderMove,
  IconMarkdown,
  IconNewDoc,
  IconPencil,
  IconTrash,
  IconUserAdd,
} from "@/components/icons/central";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { useMember } from "@/hooks/use-session.ts";
import { canConvertToDoc, useConvertToDoc } from "@/hooks/use-convert-doc.ts";
import { useExportDoc } from "@/hooks/use-export-doc.ts";
import {
  useStorageList,
  useTeamspaceName,
  useTeamspaces,
  useTrashNode,
} from "@/hooks/use-storage.ts";
import { Button } from "@/components/ui/button";
import { ShareDialog } from "./share-dialog.tsx";
import { TeamspaceSettingsDialog } from "./teamspace-dialogs.tsx";
import { driveOf, type DriveRoot, type StorageNode } from "@/lib/storage.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { FolderCrumbs } from "./folder-crumbs.tsx";
import { FolderView, type FolderDialog } from "./folder-view.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { useFavoriteItem } from "./favorite-item.ts";
import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { downloadFile, downloadZip } from "@/lib/download.ts";
import { isOmniDoc } from "@omni/docs/file";
import type { DocExport } from "./editor/export-doc.ts";

const EMPTY = {
  personal: { title: "No files yet", description: "Files you add here are yours alone." },
  shared: { title: "No files yet", description: "Everyone in the workspace sees files here." },
  folder: { title: "This folder is empty", description: "Drop files here or upload them." },
  teamspace: { title: "No files yet" },
} as const;

/** A screen's folder: its drive, and the folder in it (none for the drive's top). */
export type Folder = { drive: DriveRoot; folderId?: string | undefined };

/**
 * A folder's screen as a module shows it: its trail, its items (`type` narrows them: `drive`
 * without pages, `page` pages only), and, when the folder is a page, the page above its
 * attachments. A folder opens where `folderHref` says; a private draft's trail starts at
 * `draftsHref`; a page always opens in Pages. `allowNewPage` offers New Page; deleting the space
 * on screen goes to `home`.
 */
export function FolderScreen(
  props: Folder & {
    type?: "page" | "drive";
    folderHref: (drive: DriveRoot, id?: string) => string;
    draftsHref: (draftsId: string) => string;
    allowNewPage?: boolean;
    home: string;
  },
) {
  const { drive, folderId, folderHref: href } = props;
  const place = folderId ? { parentId: folderId } : drive;
  const list = useStorageList(place, props.type ? { type: props.type } : {});
  const node = list.folder?.node;
  const native = node && isOmniDoc(node.mimeType) ? node : undefined;
  const navigate = useNavigate();
  const links = useStorageLinks();
  const canTrash = useCanTrash();
  const menu = useRowMenu(canTrash);
  const path = list.folder?.path ?? [];
  const folderHref = useMemo(() => (each: StorageNode) => href(driveOf(each), each.id), [href]);
  const label = useDriveLabel(drive);
  const draft = "space" in drive && drive.space === "personal" ? path[0] : undefined;
  const openPage = useCallback(
    (page: StorageNode, replace = false) =>
      void navigate({ href: links.page(driveOf(page), page.id), replace }),
    [links, navigate],
  );
  return (
    <FolderView
      page={native}
      allowNewPage={props.allowNewPage ?? false}
      openPage={openPage}
      title={(leaf) => (
        <FolderCrumbs
          compact={!!native}
          top={
            draft
              ? { name: draft.name, href: props.draftsHref(draft.id) }
              : { name: label, href: href(drive) }
          }
          path={draft ? path.slice(1) : path}
          href={(id) => href(drive, id)}
          leaf={leaf}
        />
      )}
      actions={
        <FileListActions
          drive={drive}
          folder={folderId ? path.at(-1) : undefined}
          showShare={!(draft && path.length <= 1)}
          home={props.home}
        />
      }
      source={{
        label: path.at(-1)?.name ?? label,
        place,
        canWrite: canWriteFolder(list.folder),
        list,
        folderHref,
        fileUrl,
        download,
        menu,
        canTrash,
        move: { kind: "member", drive, path },
        empty: folderEmpty(drive, folderId, native),
      }}
    />
  );
}

function canWriteFolder(folder: ReturnType<typeof useStorageList>["folder"]) {
  return (
    !folder || (!folder.node.lockedAt && (folder.role === "member" || folder.role === "editor"))
  );
}

function folderEmpty(
  drive: DriveRoot,
  folderId: string | undefined,
  native: StorageNode | undefined,
) {
  if (native) return { title: "No Attachments Yet" };
  if (folderId) return EMPTY.folder;
  return "space" in drive ? EMPTY[drive.space] : EMPTY.teamspace;
}

function FileListActions(props: {
  drive: DriveRoot;
  folder: { id: string; name: string } | undefined;
  showShare: boolean;
  home: string;
}) {
  return props.showShare ? (
    <ShareButton drive={props.drive} folder={props.folder ?? null} home={props.home} />
  ) : null;
}

/** The names of the drives that are not spaces. */
export const SPACE_LABEL = { personal: "Personal", shared: "Team" } as const;

/** A drive's name: My files or Shared, or the teamspace's. */
export function useDriveLabel(drive: DriveRoot) {
  const teamspace = useTeamspaceName("teamspaceId" in drive ? drive.teamspaceId : undefined);
  return "space" in drive ? SPACE_LABEL[drive.space] : (teamspace ?? "");
}

function ShareButton(props: {
  drive: DriveRoot;
  folder: { id: string; name: string } | null;
  home: string;
}) {
  const { teamspaces } = useTeamspaces();
  const teamspace =
    "teamspaceId" in props.drive
      ? teamspaces.find((each) => each.id === (props.drive as { teamspaceId: string }).teamspaceId)
      : undefined;
  const [open, setOpen] = useState(false);
  if (!props.folder && !teamspace) return null;
  return (
    <>
      <Button size="sm" onPress={() => setOpen(true)}>
        Share
      </Button>
      {open && props.folder && <ShareDialog node={props.folder} onClose={() => setOpen(false)} />}
      {open && !props.folder && teamspace && (
        <TeamspaceSettingsDialog
          teamspace={teamspace}
          home={props.home}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const fileUrl = (node: StorageNode) => storageFileUrl(node.id);
const download = (node: StorageNode) => downloadFile(fileUrl(node));

type ExportDoc = (node: StorageNode, format: DocExport) => void;

const docExports = (node: StorageNode, exportAs: ExportDoc) =>
  node.kind === "file" && fileType(node.name, node.mimeType).language === "markdown"
    ? [
        { icon: IconFilePdf, label: "Export as PDF", onAction: () => exportAs(node, "pdf") },
        { icon: IconFileText, label: "Export as Word", onAction: () => exportAs(node, "docx") },
        ...(isOmniDoc(node.mimeType)
          ? [
              {
                icon: IconMarkdown,
                label: "Export as Markdown",
                onAction: () => exportAs(node, "md"),
              },
            ]
          : []),
      ]
    : [];

export function useCanTrash() {
  const { member } = useMember();
  const manager = /\b(owner|admin)\b/.test(member.role);
  const { teamspaces } = useTeamspaces();
  const owned = useMemo(
    () => new Set(teamspaces.filter((t) => t.role === "owner").map((t) => t.id)),
    [teamspaces],
  );
  return useCallback(
    (node: StorageNode) =>
      node.space === "personal" ||
      manager ||
      node.createdByMemberId === member.id ||
      (!!node.teamspaceId && owned.has(node.teamspaceId)),
    [manager, member.id, owned],
  );
}

export function useRowMenu(canTrash: (node: StorageNode) => boolean) {
  const favorite = useFavoriteItem();
  const trash = useTrashNode();
  const trashNode = trash.mutate;
  const exportDoc = useExportDoc().mutate;
  const convert = useConvertToDoc().run;
  const exportAs = useCallback<ExportDoc>(
    (node, format) =>
      exportDoc(
        { node, format },
        { onError: (error) => storageErrorToast(error, `“${node.name}” was not exported`) },
      ),
    [exportDoc],
  );
  return useCallback(
    (node: StorageNode, open: (dialog: FolderDialog) => void) => {
      const result: SettingsRowMenuItem[] = [
        ...(isOmniDoc(node.mimeType)
          ? []
          : [
              {
                icon: IconDownload,
                label: "Download",
                onAction: () => (node.kind === "file" ? download(node) : downloadZip([node.id])),
              },
            ]),
        ...docExports(node, exportAs),
        ...(canConvertToDoc(node)
          ? [
              {
                icon: IconNewDoc,
                label: "Convert to Wok Page",
                onAction: () => void convert([node]),
              },
            ]
          : []),
        { icon: IconUserAdd, label: "Share", onAction: () => open({ dialog: "share", node }) },
        { icon: IconPencil, label: "Rename", onAction: () => open({ dialog: "rename", node }) },
        { icon: IconFolderMove, label: "Move", onAction: () => open({ dialog: "move", node }) },
        favorite(node),
        ...(node.kind === "file"
          ? [
              {
                icon: IconComment,
                label: "Comments",
                onAction: () => open({ dialog: "comments", node }),
              },
              {
                icon: IconClock3,
                label: "Versions",
                onAction: () => open({ dialog: "versions", node }),
              },
            ]
          : []),
        ...(node.mimeType === "application/pdf"
          ? [
              {
                icon: IconSignature,
                label: "Signatures",
                onAction: () => open({ dialog: "signatures", node }),
              },
            ]
          : []),
        ...(canTrash(node)
          ? [
              {
                icon: IconTrash,
                label: "Move to trash",
                danger: true,
                onAction: () =>
                  trashNode(
                    { id: node.id },
                    { onError: (error) => storageErrorToast(error, "It was not moved to Trash") },
                  ),
              },
            ]
          : []),
      ];
      return result;
    },
    [canTrash, trashNode, exportAs, favorite],
  );
}
