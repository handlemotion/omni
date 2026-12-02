import { fileType } from "@omni/client";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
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
  IconPaperclip,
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
  type DriveRoot,
  type StorageNode,
  type StoragePlace,
  type StorageSpace,
} from "@/lib/storage.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { FolderCrumbs } from "./folder-crumbs.tsx";
import { FolderView, type FolderDialog } from "./folder-view.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { drivePath, SPACE_LABEL } from "./storage-nav.tsx";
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
export function useStorageHref() {
  const href = useOptionalStorageHref();
  if (!href) throw new Error("useStorageHref outside a workspace route");
  return href;
}

/** Where a space or folder opens in this workspace; null on a page outside one (a shared link). */
export function useOptionalStorageHref() {
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const { workspace } = useParams({ strict: false }) as { workspace?: string };
  return useMemo(
    () =>
      workspace
        ? (drive: StorageSpace | DriveRoot, folderId?: string) =>
            workspaceHref(
              workspace,
              `${drivePath(typeof drive === "string" ? { space: drive } : drive)}${folderId ? `/${encodeURIComponent(folderId)}` : ""}${mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : ""}`,
            )
        : null,
    [mailbox, workspace],
  );
}

export function FileList({ drive, folderId }: { drive: DriveRoot; folderId?: string }) {
  const place: StoragePlace = folderId ? { parentId: folderId } : drive;
  const list = useStorageList(place);
  const navigate = useNavigate();
  const { view } = useSearch({ strict: false }) as { view?: string };
  const page = list.folder?.node;
  const native = page && isOmniDoc(page.mimeType) ? page : undefined;
  const attachments = view === "attachments";
  const href = useStorageHref();
  const canTrash = useCanTrash();
  const menu = useRowMenu(canTrash);
  const path = list.folder?.path ?? [];
  const folderHref = useMemo(() => (node: StorageNode) => href(driveOf(node), node.id), [href]);
  const label = useDriveLabel(drive);
  const hidden = "space" in drive && drive.space === "personal";
  const drafts = path[0];
  const openPage = useCallback(
    (node: StorageNode) => void navigate({ href: href(driveOf(node), node.id) }),
    [href, navigate],
  );
  return (
    <FolderView
      page={attachments ? undefined : native}
      pageAttachments={!!native}
      openPage={openPage}
      pageAction={(node) => <PageAttachmentsButton url={href(driveOf(node), node.id)} />}
      title={(leaf) => (
        <FolderCrumbs
          compact={!!native}
          top={
            hidden && drafts
              ? { name: drafts.name, href: href(drive, drafts.id) }
              : { name: label, href: href(drive) }
          }
          path={hidden ? path.slice(1) : path}
          href={(id) => href(drive, id)}
          leaf={
            leaf ??
            (native && attachments
              ? "Attachments"
              : view === "files" && !folderId
                ? "Files"
                : undefined)
          }
        />
      )}
      actions={
        <FileListActions
          drive={drive}
          folder={folderId ? path.at(-1) : undefined}
          page={native}
          view={view}
          showShare={!(hidden && path.length <= 1)}
        />
      }
      source={{
        label: path.at(-1)?.name ?? label,
        place,
        canWrite:
          !page?.lockedAt &&
          (!list.folder || list.folder.role === "member" || list.folder.role === "editor"),
        list,
        folderHref,
        fileUrl,
        download,
        menu,
        canTrash,
        move: { kind: "member", drive, path },
        empty: native
          ? { title: "No Attachments Yet" }
          : folderId
            ? EMPTY.folder
            : "space" in drive
              ? EMPTY[drive.space]
              : EMPTY.teamspace,
      }}
    />
  );
}

function PageAttachmentsButton({ url }: { url: string }) {
  const navigate = useNavigate();
  return (
    <Button
      size="sm"
      intent="outline"
      onPress={() =>
        void navigate({ href: `${url}${url.includes("?") ? "&" : "?"}view=attachments` })
      }
    >
      <IconPaperclip data-slot="icon" />
      Attachments
    </Button>
  );
}

function FileListActions(props: {
  drive: DriveRoot;
  folder: { id: string; name: string } | undefined;
  page: StorageNode | undefined;
  view: string | undefined;
  showShare: boolean;
}) {
  const { drive, folder, page, view, showShare } = props;
  const href = useStorageHref();
  const navigate = useNavigate();
  return (
    <>
      {!folder && "teamspaceId" in drive && view === "files" && (
        <Button size="sm" intent="outline" onPress={() => void navigate({ href: href(drive) })}>
          Pages
        </Button>
      )}
      {page && view === "attachments" && (
        <Button
          size="sm"
          intent="outline"
          onPress={() => void navigate({ href: href(drive, page.id) })}
        >
          Page
        </Button>
      )}
      {showShare && <ShareButton drive={drive} folder={folder ?? null} />}
    </>
  );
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
    [canTrash, trashNode, exportAs],
  );
}
