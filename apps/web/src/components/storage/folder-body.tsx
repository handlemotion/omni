import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Skeleton } from "skullet/react";
import {
  IconCanvas,
  IconFolderPlus,
  IconNewDoc,
  IconPlus,
  IconTable,
} from "@/components/icons/central";
import { EmptyState } from "@/components/empty/empty-state";
import { ListFailed } from "@/components/inbox/thread-list";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { Button } from "@/components/ui/button";
import { DropZone } from "@/components/ui/drop-zone";
import { FileTrigger } from "@/components/ui/file-trigger";
import type { ContextMenuEntry } from "@/components/ui/context-menu";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import type { InlineRename } from "@/hooks/use-inline-rename.ts";
import type { NodeSelection } from "@/hooks/use-node-selection.ts";
import type { StorageNode } from "@/lib/storage.ts";
import type { Picked } from "@/lib/storage-upload-tree.ts";
import { FileSections, FileSectionsBones, type Drafts } from "./file-sections.tsx";
import type { FolderSource } from "./folder-view.tsx";
import type { OpenFile } from "@/hooks/use-open-storage-file.ts";
import { useInPane } from "./in-pane.ts";
import { NodeMenu } from "./node-menu.tsx";
import { dropOperation, placeKey, useDropInto, useRoomDrop, type NodeDrag } from "./node-drag.tsx";

interface Actions {
  onNewFolder: () => void;
  /** Makes a doc here and opens it; absent where docs can't be made. */
  onNewDoc?: (() => void) | undefined;
  newDocPending?: boolean | undefined;
  onFiles: (files: File[] | Picked) => void;
  /** The page's own actions (a record's Add from Drive), placed before New Page. */
  extra?: ReactNode;
}

/** Loaded and holding nothing: the actions leave the header for the empty state. */
export const folderIsEmpty = (source: FolderSource, drafts: Drafts) =>
  !source.list.isPending &&
  !source.list.isError &&
  !source.list.nodes.length &&
  !drafts.list.length;

export function FolderBody(
  props: Actions & {
    source: FolderSource;
    inline?: boolean;
    menu: (node: StorageNode) => SettingsRowMenuItem[];
    open: OpenFile;
    drafts: Drafts;
    rename: InlineRename;
    selection: NodeSelection;
    /** A right-click on an item of a selection of several: the selection's actions. */
    selectionMenu?: { ids: ReadonlySet<string>; menu: () => ContextMenuEntry[] } | undefined;
    /** A right-click between the items: the folder's own actions. */
    background?: (() => ContextMenuEntry[]) | undefined;
    onKeyDown: (event: KeyboardEvent) => void;
  },
) {
  const { source } = props;
  const drag = useFolderDrag(source);
  const into = useDropInto();
  const room = useRoomDrop("page", drag.here);
  const kept = useKeptScroll(JSON.stringify([source.shareId ?? null, source.place]));
  const content = useCallback(
    (element: HTMLDivElement | null) => {
      room(element);
      kept(element);
    },
    [room, kept],
  );
  return (
    <DropZone
      bare
      aria-label={`Upload to ${source.label}`}
      isDisabled={!source.canWrite}
      className={props.inline ? "block min-w-0" : "block min-h-0 min-w-0 flex-1 overflow-y-auto"}
      getDropOperation={() => (drag.here ? dropOperation(drag.here) : "cancel")}
      onDrop={(event) => {
        if (drag.here) void into(drag.here, event.items);
      }}
    >
      <div ref={content} className="flex min-h-full flex-col" onKeyDownCapture={props.onKeyDown}>
        <Content {...props} drag={drag} />
      </div>
    </DropZone>
  );
}

const scrolledTo = new Map<string, number>();

const INTENTS = ["wheel", "pointerdown", "keydown", "touchstart"] as const;
const RESTORE_MS = 5000;
const HOLD_MS = 500;

function useKeptScroll(key: string) {
  const content = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const inner = content.current;
    const element = inner?.parentElement;
    if (!inner || !element) return;
    const target = scrolledTo.get(key) ?? 0;
    let touched = target === 0;
    const touch = () => {
      touched = true;
      grown.disconnect();
    };
    const timers: ReturnType<typeof setTimeout>[] = touched ? [] : [setTimeout(touch, RESTORE_MS)];
    let held = false;
    const apply = () => {
      if (touched) return;
      if (element.scrollTop !== target) element.scrollTop = target;
      if (held || element.scrollTop !== target) return;
      held = true;
      timers.push(setTimeout(touch, HOLD_MS));
    };
    const keep = () => {
      if (touched) scrolledTo.set(key, element.scrollTop);
      else apply();
    };
    const grown = new ResizeObserver(apply);
    grown.observe(inner);
    apply();
    element.addEventListener("scroll", keep, { passive: true });
    for (const intent of INTENTS) element.addEventListener(intent, touch, { passive: true });
    return () => {
      for (const timer of timers) clearTimeout(timer);
      grown.disconnect();
      element.removeEventListener("scroll", keep);
      for (const intent of INTENTS) element.removeEventListener(intent, touch);
    };
  }, [key]);
  return useCallback((element: HTMLElement | null) => {
    content.current = element;
  }, []);
}

const useFolderDrag: (source: FolderSource) => NodeDrag = (source) => {
  const { place, shareId, canWrite } = source;
  return useMemo(() => {
    const door = { shareId, canWrite };
    return { door, here: { ...door, place } };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [shareId, canWrite, placeKey(place)]);
};

function Content(props: Parameters<typeof FolderBody>[0] & { drag: NodeDrag }) {
  const { source, open } = props;
  const { list } = source;
  const { select } = open;
  const inPane = useInPane();
  const selected = useMemo(
    () => ({ id: open.id, onChange: (id: string | null) => select(id) }),
    [open.id, select],
  );
  if (list.isPending) {
    return (
      <Skeleton loading label="Loading files" skeleton={<FileSectionsBones />}>
        {null}
      </Skeleton>
    );
  }
  if (list.isError) {
    return (
      <Centered>
        <ListFailed retry={() => void list.refetch()} />
      </Centered>
    );
  }
  if (!list.nodes.length && !props.drafts.list.length) {
    if (props.inline) return null;
    return (
      <NodeMenu nodes={list.nodes} menu={props.menu} background={props.background}>
        <EmptyState figure="drawer" {...source.empty}>
          {!inPane && <HeaderActions {...props} canWrite={source.canWrite} />}
        </EmptyState>
      </NodeMenu>
    );
  }
  return (
    <NodeMenu
      nodes={list.nodes}
      menu={props.menu}
      selection={props.selectionMenu}
      background={props.background}
    >
      <FileSections
        label={source.label}
        nodes={list.nodes}
        href={source.folderHref}
        fileUrl={source.fileUrl}
        peek={!source.shareId}
        open={selected}
        menu={props.menu}
        drafts={props.drafts}
        rename={props.rename}
        selection={props.selection}
        drag={props.drag}
        loadMore={list.hasNextPage && !list.isFetchingNextPage ? fetchNext(list) : undefined}
      />
    </NodeMenu>
  );
}

const nextPage = new WeakMap<object, () => void>();
function fetchNext(list: FolderSource["list"]) {
  let next = nextPage.get(list.fetchNextPage);
  if (!next) {
    next = () => void list.fetchNextPage();
    nextPage.set(list.fetchNextPage, next);
  }
  return next;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col">{children}</div>;
}

/**
 * New (folder, doc, and sheet and canvas to come) and Upload, for whoever may write: in the
 * header, or centered in the empty state while the folder holds nothing.
 */
export function HeaderActions(props: Actions & { canWrite: boolean }) {
  if (!props.canWrite) return null;
  return (
    <>
      <MenuTrigger>
        <Button intent="outline" size="sm" isPending={props.newDocPending}>
          <IconPlus data-slot="icon" />
          New
        </Button>
        <Menu
          placement="bottom end"
          aria-label="New"
          className="text-start"
          popover={{ className: "min-w-56" }}
        >
          <MenuItem id="folder" textValue="New folder" onAction={props.onNewFolder}>
            <IconFolderPlus data-slot="icon" />
            <MenuLabel>New folder</MenuLabel>
          </MenuItem>
          <MenuItem
            id="doc"
            textValue="New Page"
            isDisabled={!props.onNewDoc}
            onAction={props.onNewDoc}
          >
            <IconNewDoc data-slot="icon" />
            <MenuLabel>New Page</MenuLabel>
          </MenuItem>
          <MenuItem id="sheet" textValue="New sheet" isDisabled>
            <IconTable data-slot="icon" />
            <MenuLabel>New sheet</MenuLabel>
          </MenuItem>
          <MenuItem id="canvas" textValue="New canvas" isDisabled>
            <IconCanvas data-slot="icon" />
            <MenuLabel>New canvas</MenuLabel>
          </MenuItem>
        </Menu>
      </MenuTrigger>
      <FileTrigger allowsMultiple onSelect={(files) => props.onFiles([...(files ?? [])])}>
        <Button size="sm">Upload</Button>
      </FileTrigger>
    </>
  );
}
