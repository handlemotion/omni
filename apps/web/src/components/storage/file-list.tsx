import { fileType } from "@omni/client";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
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
import {
  driveOf,
  pagePath,
  storagePath,
  type DriveRoot,
  type StorageNode,
  type StorageSpace,
} from "@/lib/storage.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { FolderCrumbs } from "./folder-crumbs.tsx";
import { FolderView, type FolderDialog } from "./folder-view.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { useFavoriteItem } from "./favorite-item.ts";
import { SPACE_LABEL } from "./storage-nav.tsx";
import { workspaceHref } from "@/lib/workspaces.ts";
import { downloadFile, downloadZip } from "@/lib/download.ts";
import { isOmniDoc } from "@omni/docs/file";
import type { DocExport } from "./editor/export-doc.ts";

const EMPTY = {
  personal: { title: "No files yet", description: "Files you add here are yours alone." },
  shared: { title: "No files yet", description: "Everyone in the workspace sees files here." },
  folder: { title: "This folder is empty", description: "Drop files here or upload them." },
  teamspace: { title: "No files yet" },
} as const;

/** A link inside Storage, keeping the mailbox the switcher shows for the way back to mail. */
export function useStorageHref(pages = false) {
  const href = useOptionalStorageHref(pages);
  if (!href) throw new Error("useStorageHref outside a workspace route");
  return href;
}

/** Where a space or folder opens in this workspace; null on a page outside one (a shared link). */
export function useOptionalStorageHref(pages = false) {
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const { workspace } = useParams({ strict: false }) as { workspace?: string };
  const path = pages ? pagePath : storagePath;
  return useMemo(
    () =>
      workspace
        ? (drive: StorageSpace | DriveRoot, folderId?: string) =>
            workspaceHref(
              workspace,
              `${path(typeof drive === "string" ? { space: drive } : drive, folderId)}${mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : ""}`,
            )
        : null,
    [mailbox, path, workspace],
  );
}

export function FileList({
  drive,
  folderId,
  pages = false,
  drafts = false,
}: {
  drive: DriveRoot;
  folderId?: string;
  pages?: boolean;
  drafts?: boolean;
}) {
  const { place, list, native, redirect } = useLibraryFolder({ drive, folderId, pages, drafts });
  const navigate = useNavigate();
  const href = useStorageHref(pages);
  const pageHref = useStorageHref(true);
  const canTrash = useCanTrash();
  const menu = useRowMenu(canTrash);
  const path = list.folder?.path ?? [];
  const folderHref = useMemo(() => (node: StorageNode) => href(driveOf(node), node.id), [href]);
  const label = useDriveLabel(drive);
  const hidden = "space" in drive && drive.space === "personal";
  const draftFolder = path[0];
  const openPage = useCallback(
    (node: StorageNode, replace = false) =>
      void navigate({ href: pageHref(driveOf(node), node.id), replace }),
    [pageHref, navigate],
  );
  if (redirect) return null;
  return (
    <FolderView
      page={native}
      allowNewPage={pages}
      openPage={openPage}
      title={(leaf) => (
        <FolderCrumbs
          compact={!!native}
          top={folderTop(href, drive, label, hidden ? draftFolder : undefined, pages)}
          path={hidden ? path.slice(1) : path}
          href={(id) => href(drive, id)}
          leaf={leaf}
        />
      )}
      actions={
        <FileListActions
          drive={drive}
          folder={folderId ? path.at(-1) : undefined}
          showShare={!(hidden && path.length <= 1)}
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

function useLibraryFolder(props: {
  drive: DriveRoot;
  folderId: string | undefined;
  pages: boolean;
  drafts: boolean;
}) {
  const { drive, folderId, pages, drafts } = props;
  const place = folderId ? { parentId: folderId } : drive;
  const type = drafts ? "page" : pages ? undefined : "drive";
  const list = useStorageList(place, type ? { type } : {});
  const node = list.folder?.node;
  const native = node && isOmniDoc(node.mimeType) ? node : undefined;
  const actual = drafts || !list.folder ? undefined : (list.folder.inPages ?? Boolean(native));
  const redirect = useLibraryRedirect({ drive, folderId, pages, actual });
  return { place, list, native, redirect };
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

function useLibraryRedirect(props: {
  drive: DriveRoot;
  folderId: string | undefined;
  pages: boolean;
  actual: boolean | undefined;
}) {
  const { drive, folderId, pages, actual } = props;
  const href = useStorageHref(!pages);
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  const redirect = actual !== undefined && pages !== actual;
  useEffect(() => {
    if (!redirect) return;
    const url = new URL(href(drive, folderId), window.location.origin);
    for (const [key, value] of Object.entries(search)) {
      if (typeof value === "string" && (key !== "view" || value !== "files"))
        url.searchParams.set(key, value);
    }
    void navigate({ href: url.pathname + url.search, replace: true });
  }, [redirect, href, drive, folderId, search, navigate]);
  return redirect;
}

function folderTop(
  href: ReturnType<typeof useStorageHref>,
  drive: DriveRoot,
  label: string,
  draftFolder: { id: string; name: string } | undefined,
  pages: boolean,
) {
  if (!draftFolder) return { name: label, href: href(drive) };
  const path = href(drive, draftFolder.id);
  return { name: draftFolder.name, href: pages ? pageHrefForDrafts(path) : path };
}

function FileListActions(props: {
  drive: DriveRoot;
  folder: { id: string; name: string } | undefined;
  showShare: boolean;
}) {
  return props.showShare ? <ShareButton drive={props.drive} folder={props.folder ?? null} /> : null;
}

/** A drive's name: My files or Shared, or the teamspace's. */
export function useDriveLabel(drive: DriveRoot) {
  const teamspace = useTeamspaceName("teamspaceId" in drive ? drive.teamspaceId : undefined);
  return "space" in drive ? SPACE_LABEL[drive.space] : (teamspace ?? "");
}

function ShareButton(props: { drive: DriveRoot; folder: { id: string; name: string } | null }) {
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
        <TeamspaceSettingsDialog teamspace={teamspace} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

const pageHrefForDrafts = (href: string) => href.replace(/\/pages\/my\/[^?]+/, "/pages/drafts");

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
