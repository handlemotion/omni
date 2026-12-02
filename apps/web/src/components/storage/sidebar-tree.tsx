import { useSearch } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import { useDrop } from "react-aria-components/useDrop";
import { IconEllipsis, IconFolder, IconFileText } from "@/components/icons/central";
import { SidebarTreeBones, SidebarTreeRow } from "@/components/shell/sidebar-tree-row";
import { SidebarSection } from "@/components/ui/sidebar";
import { useSidebarExpanded } from "@/hooks/use-sidebar-expanded.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { storagePagesQuery, storagePath, type StorageNode } from "@/lib/storage.ts";
import { useSeen } from "./file-card.tsx";
import { dropOperation, useDropInto, useNodeDrag, type DropData } from "./node-drag.tsx";
import { useDriveRowMenu, usePageRowMenu } from "./sidebar-menus.tsx";

export function SidebarGroup(props: {
  teamspaceId: string;
  label: string;
  mailbox?: string | undefined;
}) {
  const { teamspaceId } = props;
  const closed = useSidebarExpanded("drive-groups-closed", `teamspace:${teamspaceId}`);
  const open = { value: !closed.value, toggle: closed.toggle };
  const path = storagePath({ teamspaceId });
  const { href, place } = useWorkspacePaths();
  const view = useSearch({
    strict: false,
    select: (search) => (search as { view?: string; file?: string }).view,
  });
  const mail = props.mailbox ? `?mailbox=${encodeURIComponent(props.mailbox)}` : "";
  const menu = useDriveRowMenu({ teamspaceId }, path, open);
  const section = useRef<HTMLDivElement>(null);
  const seen = useSeen(section);
  return (
    <SidebarSection ref={section}>
      {menu.dialogs}
      <div {...menu.props}>
        <SidebarTreeRow
          heading
          href={href(path + mail)}
          depth={0}
          isCurrent={place === path && !view}
          label={props.label}
          expand={open}
        />
      </div>
      {open.value && seen && <PageRows teamspaceId={teamspaceId} mailbox={props.mailbox} />}
    </SidebarSection>
  );
}

function PageRows(props: { teamspaceId: string; mailbox?: string | undefined }) {
  const { teamspaceId, mailbox } = props;
  const { href, place } = useWorkspacePaths();
  const view = useSearch({ strict: false, select: (search) => (search as { view?: string }).view });
  const list = useInfiniteQuery(storagePagesQuery(teamspaceId));
  const path = storagePath({ teamspaceId });
  const query = mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : "";
  return (
    <>
      {list.isPending && <SidebarTreeBones depth={0} />}
      {list.data?.pages.flatMap(({ nodes }) =>
        nodes.map((node) => <PageRow key={node.id} node={node} path={path} search={query} />),
      )}
      {list.hasNextPage && (
        <SidebarTreeRow
          isCurrent={false}
          depth={0}
          icon={<IconEllipsis className="size-icon" />}
          label="Show More"
          onPress={() => !list.isFetchingNextPage && void list.fetchNextPage()}
        />
      )}
      <SidebarTreeRow
        href={href(`${path}?view=files${mailbox ? `&mailbox=${encodeURIComponent(mailbox)}` : ""}`)}
        isCurrent={place === path && view === "files"}
        depth={0}
        icon={<IconFolder className="size-icon" />}
        label="Files"
      />
    </>
  );
}

function PageRow(props: { node: StorageNode; path: string; search: string }) {
  const { node, path } = props;
  const { href, place } = useWorkspacePaths();
  const page = `${path}/${encodeURIComponent(node.id)}`;
  const ref = useRef<HTMLDivElement>(null);
  const into = useDropInto();
  const to = useMemo(
    () => ({ place: { parentId: node.id }, canWrite: !node.lockedAt }),
    [node.id, node.lockedAt],
  );
  const drop = useMemo<DropData>(() => ({ to, folder: true }), [to]);
  const source = useMemo(() => ({ node, look: "tree" as const }), [node]);
  const drag = useNodeDrag(`tree:node:${node.id}`, source, drop);
  const { dropProps, isDropTarget } = useDrop({
    ref,
    getDropOperation: () => dropOperation(to),
    onDrop: (event) => void into(to, event.items),
  });
  const menu = usePageRowMenu(node, page, props.search);
  const { "aria-describedby": _described, ...target } = dropProps;
  const { onPointerDown, ...lift } = drag.props;
  return (
    <>
      {menu.dialogs}
      <div
        ref={(element) => {
          ref.current = element;
          drag.ref(element);
        }}
        {...target}
        {...lift}
        {...menu.props}
        onPointerDownCapture={onPointerDown}
        data-drop-target={isDropTarget || undefined}
        className="data-drop-target:**:data-[slot=sidebar-item]:bg-primary/10 data-drive-target:**:data-[slot=sidebar-item]:bg-primary/10 data-lifted:opacity-40"
      >
        <SidebarTreeRow
          href={href(page + props.search)}
          isCurrent={place === page}
          depth={0}
          icon={<IconFileText className="size-icon" />}
          label={node.name}
        />
      </div>
    </>
  );
}
