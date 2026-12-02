import { isOmniDoc } from "@omni/docs/file";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { ResizeGrip, useStoredWidth } from "@/components/ui/resize-grip";
import { useFullScreen } from "@/hooks/use-full-screen.ts";
import { useFolderDrafts } from "@/hooks/use-folder-drafts.ts";
import { useInlineRename, type InlineRename, type RenameAt } from "@/hooks/use-inline-rename.ts";
import { useIsMobile } from "@/hooks/use-mobile.ts";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import { useNodeSelection, type NodeSelection } from "@/hooks/use-node-selection.ts";
import { useOptimisticSearch } from "@/hooks/use-optimistic-search.ts";
import { useUploads } from "@/hooks/use-storage.ts";
import { storageNodeQuery } from "@/lib/storage-comments.ts";
import { driveKey, driveOf, type StorageNode, type StoragePlace } from "@/lib/storage.ts";
import { placeKey } from "./node-drag.tsx";
import type { Picked } from "@/lib/storage-upload-tree.ts";
import { MoveDialog, type MoveScope } from "./file-dialogs.tsx";
import { canEditFile, isDoc } from "./editor/document-editor.tsx";
import { FolderBody, folderIsEmpty } from "./folder-body.tsx";
import { FolderActions, FolderBottomBar, FolderPane } from "./folder-bars.tsx";
import { useFolderContextMenus, useNewFolderRequest } from "./folder-context.tsx";
import { PreviewPanel } from "./preview/preview-panel.tsx";
import { useWarmNeighbors } from "./preview/warm-preview.ts";
import { useBulkTrash } from "./selection-bar.tsx";
import { ShareDialog } from "./share-dialog.tsx";
import { SignaturesDialog } from "./signatures-dialog.tsx";
import { storageErrorToast } from "./storage-errors.ts";
import { StorageFrame } from "./storage-frame.tsx";
import { UploadsPanel } from "./uploads-panel.tsx";
import { VersionsDialog } from "./versions-dialog.tsx";
import { CommentsPanel } from "./comments-panel.tsx";

export type FolderDialog = {
  dialog: "rename" | "move" | "share" | "versions" | "comments" | "signatures";
  node: StorageNode;
} | null;

export interface FolderSource {
  /** The folder's own name, for the table and the drop target. */
  label: string;
  place: StoragePlace;
  /** Through a shared link's door; else the member's. */
  shareId?: string | undefined;
  /** New folder, Upload and drops, and the rows' changes. */
  canWrite: boolean;
  /** False for a shared link's viewer: a doc opens with no comments. */
  canComment?: boolean;
  /** False on a shared link that forbids downloads: a doc has no Export. */
  canExport?: boolean;
  list: {
    nodes: StorageNode[];
    isPending: boolean;
    isError: boolean;
    refetch: () => unknown;
    hasNextPage: boolean;
    fetchNextPage: () => unknown;
    isFetchingNextPage: boolean;
  };
  /** Where a folder's row leads. */
  folderHref: (node: StorageNode) => string;
  /** Where a file's bytes are read through this door: Download and the preview. */
  fileUrl: (node: StorageNode) => string;
  /** Absent on a view-only link: no Download, alone or as a zip. */
  download?: ((node: StorageNode) => void) | undefined;
  /** The rows' actions, given the way to open this page's dialogs. */
  menu: (node: StorageNode, open: (dialog: FolderDialog) => void) => SettingsRowMenuItem[];
  /** Whether Move to trash is offered for it, alone or in a selection. */
  canTrash: (node: StorageNode) => boolean;
  move: MoveScope;
  empty: { title: string; description?: string };
}

const PREVIEW_WIDTH = 560;

const downloadOf = (source: FolderSource, node: StorageNode) => {
  const { download } = source;
  return download && (() => download(node));
};
const PREVIEW_MIN = 360;
const PREVIEW_MAX = 4096;
const FOLDER_MIN = 320;
const COMMENTS_WIDTH = 360;

export function FolderView(props: {
  /** The header's leading part; given a doc's name, the trail down to that doc. */
  title: (leaf?: string) => ReactNode;
  /** False outside the app shell. */
  sidebar?: boolean;
  source: FolderSource;
  page?: StorageNode | undefined;
  pageAction?: ((node: StorageNode) => ReactNode) | undefined;
  openPage?: ((node: StorageNode) => void) | undefined;
  pageAttachments?: boolean;
  /** More of the header's actions, before New folder and Upload (a CRM record's Add from Drive). */
  actions?: ReactNode;
  /**
   * `bottom`: no header; the actions and Upload sit in a bar under the files, after the trail,
   * as a CRM record's tabs end (its Files tab).
   */
  bar?: "top" | "bottom";
}) {
  const { source } = props;
  const shell = props.sidebar !== false;
  const { upload } = useUploads();
  const [dialog, setDialog] = useState<FolderDialog>(null);
  const close = () => setDialog(null);
  const send = (files: File[] | Picked) =>
    (Array.isArray(files) ? files.length > 0 : files.files.length + files.folders.length > 0) &&
    upload(
      files,
      { place: source.place, shareId: source.shareId, pageAttachment: props.pageAttachments },
      (name, error) => storageErrorToast(error, `“${name}” was not uploaded`),
    );
  const open = useOpenFile(source.list, source.shareId ? undefined : source.place, props.openPage);
  useWarmNeighbors([open.next, open.previous], source.fileUrl);
  const selection = useNodeSelection(source.list.nodes, placeKeyOf(source), open.id);
  const [movingSelection, setMovingSelection] = useState(false);
  const selectionKeys = useSelectionKeys(selection, source);
  const comments = useCommentsPanel(source.list);
  const folders = useFolderDrafts({
    place: source.place,
    shareId: source.shareId,
    nodes: source.list.nodes,
    ready: !source.list.isPending && !source.list.isError,
  });
  const drafts = useMemo(
    () => ({ list: folders.drafts, handlers: { finish: folders.finish, onType: folders.onType } }),
    [folders.drafts, folders.finish, folders.onType],
  );
  const { rename, start: startRename } = useInlineRename({
    shareId: source.shareId,
    nodes: props.page ? [] : source.list.nodes,
  });
  const menuAt = useCallback(
    (at: RenameAt) => (node: StorageNode) =>
      source.menu(node, (next) => {
        if (next?.dialog === "comments") comments.select(next.node.id);
        else if (next?.dialog === "rename") startRename(next.node, at);
        else setDialog(next);
      }),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the menu builder is the dependency
    [source.menu, startRename],
  );
  const menu = useMemo(() => menuAt("list"), [menuAt]);

  const docs = useDocs(source, open, props.openPage);
  const node = open.node ?? props.page;
  const ownPage = !open.node;
  const { page, phone, hideFolder, split } = useLayout(node, ownPage || docs.wide, !!comments.node);
  const preview = useStoredWidth(
    "omni:file-preview-width",
    PREVIEW_WIDTH,
    PREVIEW_MIN,
    PREVIEW_MAX,
  );
  useNewFolderRequest(source.place, folders.start);
  const context = useFolderContextMenus({
    source,
    selection,
    onNewFolder: folders.start,
    onNewDoc: docs.make,
    onFiles: send,
    onMove: () => setMovingSelection(true),
  });
  const rowRef = useRef<HTMLDivElement>(null);
  const folderRef = useRef<HTMLDivElement>(null);
  const [resizing, setResizing] = useState(false);
  const body = (
    <FolderBody
      source={source}
      selection={selection}
      selectionMenu={context.selection}
      background={context.background}
      onKeyDown={selectionKeys}
      menu={menu}
      open={open}
      drafts={drafts}
      rename={rename}
      extra={props.actions}
      onNewFolder={folders.start}
      onNewDoc={docs.make}
      newDocPending={docs.making}
      onFiles={send}
    />
  );

  return (
    <div
      ref={rowRef}
      className={`flex min-h-0 min-w-0 ${shell ? "h-svh" : "flex-1"} ${resizing ? "cursor-ew-resize select-none" : ""}`}
    >
      {!hideFolder && (
        <div
          ref={folderRef}
          className={`flex min-w-0 flex-1 flex-col ${split || comments.node ? "min-w-80" : ""}`}
        >
          {props.bar === "bottom" ? (
            <FolderPane
              bar={
                <FolderBottomBar
                  trail={props.title()}
                  actions={props.actions}
                  selection={selection}
                  source={source}
                  onFiles={send}
                  onMove={() => setMovingSelection(true)}
                />
              }
            >
              {body}
            </FolderPane>
          ) : (
            <StorageFrame
              title={props.title()}
              sidebar={props.sidebar}
              actions={
                <FolderActions
                  extra={props.actions}
                  empty={folderIsEmpty(source, drafts)}
                  loading={source.list.isPending}
                  selection={selection}
                  source={source}
                  onNewFolder={folders.start}
                  onNewDoc={docs.make}
                  newDocPending={docs.making}
                  onFiles={send}
                  onMove={() => setMovingSelection(true)}
                />
              }
            >
              {body}
              <UploadsPanel />
            </StorageFrame>
          )}
        </div>
      )}
      {node && (
        <div
          style={split ? { width: preview.width } : undefined}
          className={`relative flex min-w-0 ${split ? "shrink" : "flex-1"}`}
          onKeyDown={(event) => stepPreview(event, open)}
        >
          {split && (
            <ResizeGrip
              label="Resize folder"
              width={() => folderRef.current?.offsetWidth ?? 0}
              onResize={(width) =>
                preview.set((rowRef.current?.offsetWidth ?? 0) - Math.max(FOLDER_MIN, width))
              }
              onReset={preview.reset}
              onResizingChange={setResizing}
            />
          )}
          <FolderPreview
            node={node}
            source={source}
            ownPage={ownPage}
            fullScreen={hideFolder}
            wide={page}
            shell={shell}
            open={open}
            toggleWide={docs.toggleWide}
            menu={menuAt("preview")(node)}
            rename={rename}
            title={props.title}
            pageAction={props.pageAction}
          />
        </div>
      )}
      {comments.node && (
        <div
          style={phone ? undefined : { width: COMMENTS_WIDTH }}
          className={`flex min-w-0 ${phone ? "flex-1" : "shrink"}`}
        >
          <CommentsPanel
            key={comments.node.id}
            node={comments.node}
            shareId={source.shareId}
            onClose={() => comments.select(null)}
          />
        </div>
      )}
      <FolderDialogs dialog={dialog} source={source} onClose={close} />
      <MoveSelection
        open={movingSelection}
        selection={selection}
        scope={source.move}
        onClose={() => setMovingSelection(false)}
      />
    </div>
  );
}

function stepPreview(event: KeyboardEvent, open: OpenFile) {
  if (event.defaultPrevented || isControl(event.target)) return;
  const step = { ArrowLeft: open.previous, ArrowRight: open.next }[event.key];
  if (step) open.select(step.id, true);
  else if (event.key === "Escape" && open.id) open.select(null);
  else return;
  event.preventDefault();
}

function FolderPreview(props: {
  node: StorageNode;
  source: FolderSource;
  ownPage: boolean;
  fullScreen: boolean;
  wide: boolean;
  shell: boolean;
  open: OpenFile;
  toggleWide: () => void;
  menu: SettingsRowMenuItem[];
  rename: InlineRename;
  title: (leaf?: string) => ReactNode;
  pageAction: ((node: StorageNode) => ReactNode) | undefined;
}) {
  const { node, source, ownPage } = props;
  return (
    <PreviewPanel
      key={node.id}
      node={node}
      url={source.fileUrl(node)}
      onClose={ownPage ? undefined : () => props.open.select(null)}
      onDownload={downloadOf(source, node)}
      menu={props.menu}
      rename={props.rename}
      fullScreen={props.fullScreen}
      onFullScreen={props.wide || ownPage ? undefined : props.toggleWide}
      trail={ownPage ? () => props.title() : props.title}
      pageActions={isOmniDoc(node.mimeType) ? props.pageAction?.(node) : undefined}
      shell={props.shell}
      canWrite={source.canWrite}
      canComment={source.canComment}
      canExport={source.canExport}
      shareId={source.shareId}
    />
  );
}

function useLayout(node: StorageNode | undefined, wide: boolean, commenting: boolean) {
  const phone = useIsMobile();
  const page = !!node && isDoc(node) && canEditFile(node);
  const hideFolder = (!!node && (page || wide || phone)) || (commenting && phone);
  return { page, phone, hideFolder, split: !!node && !hideFolder };
}

function useDocs(
  source: FolderSource,
  open: OpenFile,
  openPage: ((node: StorageNode) => void) | undefined,
) {
  const made = useNewDoc(source.place, source.shareId, (node) => {
    if (openPage) openPage(node);
    else open.select(node.id);
  });
  const [fullScreen, toggleFullScreen] = useFullScreen();
  return {
    make: source.shareId
      ? undefined
      : () =>
          made.mutate(undefined, {
            onError: (error) => storageErrorToast(error, "The page was not created"),
          }),
    making: made.isPending,
    wide: fullScreen,
    toggleWide: toggleFullScreen,
  };
}

function FolderDialogs(props: { dialog: FolderDialog; source: FolderSource; onClose: () => void }) {
  const { dialog, source, onClose } = props;
  if (!dialog) return null;
  const { node } = dialog;
  switch (dialog.dialog) {
    case "move":
      return <MoveDialog nodes={[node]} scope={source.move} onClose={onClose} />;
    case "share":
      return <ShareDialog node={node} onClose={onClose} />;
    case "versions":
      return <VersionsDialog node={node} shareId={source.shareId} onClose={onClose} />;
    case "comments":
    case "rename":
      return null;
    case "signatures":
      return <SignaturesDialog node={node} onClose={onClose} />;
  }
}

export interface OpenFile {
  id: string | undefined;
  node: StorageNode | undefined;
  previous: StorageNode | undefined;
  next: StorageNode | undefined;
  /** Opens a file (`replace` while stepping, so Back closes the preview), or closes it. */
  select: (id: string | null, replace?: boolean) => void;
}

const COMMENTS = ["comments"] as const;

function useOpenFile(
  list: FolderSource["list"],
  place: StoragePlace | undefined,
  openPage: ((node: StorageNode) => void) | undefined,
) {
  const { nodes } = list;
  const [file, select] = useOptimisticSearch("file", COMMENTS);
  useLoadUntilFound(list, file);
  const direct = useDeepLinkedFile(nodes, file, place);
  return useMemo(() => {
    const files = nodes.filter((n) => n.kind === "file");
    const at = file ? files.findIndex((n) => n.id === file) : -1;
    return {
      id: file,
      node: files[at] ?? direct,
      previous: at > 0 ? files[at - 1] : undefined,
      next: at >= 0 ? files[at + 1] : undefined,
      select: (id: string | null, replace?: boolean) => {
        const node = openPage && nodes.find((each) => each.id === id);
        if (node && isOmniDoc(node.mimeType)) openPage(node);
        else select(id, replace);
      },
    };
  }, [nodes, file, select, direct, openPage]);
}

function useDeepLinkedFile(
  nodes: StorageNode[],
  id: string | undefined,
  place: StoragePlace | undefined,
) {
  const listed = !id || nodes.some((n) => n.id === id);
  const read = useQuery({ ...storageNodeQuery(id ?? ""), enabled: !listed && !!place });
  const node = read.data?.node;
  if (listed || !node || !place || node.kind !== "file") return undefined;
  const here =
    "parentId" in place
      ? node.parentId === place.parentId
      : node.parentId === null && driveKey(driveOf(node)) === driveKey(place);
  return here ? node : undefined;
}

function useLoadUntilFound(list: FolderSource["list"], id: string | undefined) {
  const { nodes, hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const loaded = !id || nodes.some((n) => n.id === id);
  useEffect(() => {
    if (!loaded && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [loaded, hasNextPage, isFetchingNextPage, fetchNextPage]);
}

function useCommentsPanel(list: FolderSource["list"]) {
  const { nodes } = list;
  const { comments } = useSearch({ strict: false }) as { comments?: string };
  useLoadUntilFound(list, comments);
  const navigate = useNavigate();
  const select = useCallback(
    (id: string | null) =>
      void navigate({
        to: ".",
        search: ((prev: Record<string, unknown>) => ({
          ...prev,
          file: undefined,
          comments: id ?? undefined,
        })) as never,
      }),
    [navigate],
  );
  const node = comments ? nodes.find((n) => n.id === comments && n.kind === "file") : undefined;
  return { node, select };
}

function isControl(target: EventTarget) {
  return (
    target instanceof Element &&
    !!target.closest(
      "input, textarea, select, [contenteditable=true], video, audio, [role=menu], [role=slider]",
    )
  );
}

const placeKeyOf = (source: FolderSource) => `${source.shareId ?? ""}:${placeKey(source.place)}`;

function useSelectionKeys(selection: NodeSelection, source: FolderSource) {
  const trash = useBulkTrash(source.shareId);
  return (event: KeyboardEvent) => {
    if (event.defaultPrevented || isControl(event.target)) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && event.key.toLowerCase() === "a") {
      event.stopPropagation();
      selection.selectAll();
    } else if (event.key === "Escape" && selection.active) {
      selection.clear();
    } else if (
      selection.active &&
      ((mod && event.key === "Backspace") || event.key === "Delete") &&
      selection.nodes.every(source.canTrash)
    ) {
      void trash.run(selection.nodes).then(selection.clear);
    } else {
      return;
    }
    event.preventDefault();
  };
}

function MoveSelection(props: {
  open: boolean;
  selection: NodeSelection;
  scope: MoveScope;
  onClose: () => void;
}) {
  const { selection } = props;
  if (!props.open || !selection.active) return null;
  return (
    <MoveDialog
      nodes={selection.nodes}
      scope={props.scope}
      onClose={() => {
        props.onClose();
        selection.clear();
      }}
    />
  );
}
