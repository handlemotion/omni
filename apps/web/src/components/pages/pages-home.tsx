import { fileType } from "@omni/client";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { useRef } from "react";
import { Skeleton } from "skullet/react";
import { EmptyState } from "@/components/empty/empty-state";
import { ListFailed } from "@/components/inbox/thread-list";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { Heading } from "@/components/ui/heading";
import { useTeamspaces } from "@/hooks/use-storage.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { ago } from "@/lib/dates.ts";
import { driveOf, pagePath, storagePagesQuery, type StorageNode } from "@/lib/storage.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { FilePage } from "../storage/card-art/page.tsx";
import { FileCardBones, useSeen } from "../storage/file-card.tsx";
import { useCreatePage } from "../storage/new-menu.tsx";
import { usePageRowMenu } from "../storage/sidebar-menus.tsx";
import { StorageFrame } from "../storage/storage-frame.tsx";

const CARDS = "grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-x-3 gap-y-4 px-2.5";

/**
 * Pages' home: every page in the member's spaces, a grid of cards per space, or one space's
 * when the sidebar picks it (`?space=`). A space has no page of its own.
 */
export function PagesHome() {
  const { teamspaces } = useTeamspaces();
  const picked = useSearch({
    strict: false,
    select: (search) => (search as { space?: string }).space,
  });
  const joined = teamspaces.filter((teamspace) => teamspace.role !== null);
  const space = joined.find((teamspace) => teamspace.id === picked);
  const shown = space ? [space] : joined;
  const page = useCreatePage();
  return (
    <StorageFrame
      title={<Heading className="truncate text-md">{space?.name ?? "All Pages"}</Heading>}
      actions={
        <Button
          size="sm"
          intent="primary"
          isPending={page.pending}
          onPress={() => void page.create()}
        >
          New Page
        </Button>
      }
    >
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col gap-8 pt-2 pb-6">
          {shown.map((teamspace) => (
            <SpacePages
              key={teamspace.id}
              teamspaceId={teamspace.id}
              label={space ? undefined : teamspace.name}
            />
          ))}
          <div className="hidden flex-1 flex-col only:flex">
            <EmptyState figure="drawer" title="No Pages Yet" />
          </div>
        </div>
      </div>
    </StorageFrame>
  );
}

function SpacePages(props: { teamspaceId: string; label: string | undefined }) {
  const section = useRef<HTMLElement>(null);
  const seen = useSeen(section);
  const query = storagePagesQuery(props.teamspaceId);
  const cached = useQueryClient().getQueryData(query.queryKey) !== undefined;
  const list = useInfiniteQuery({ ...query, enabled: seen || cached });
  const pages = list.data?.pages.flatMap(({ nodes }) => nodes) ?? [];
  if (list.isPending) {
    return (
      <section ref={section} aria-label={props.label ?? "Pages"} className="flex flex-col gap-2">
        {props.label && <h2 className="px-4 text-sm text-muted-foreground">{props.label}</h2>}
        <Skeleton loading label="Loading Pages" skeleton={<FileCardBones count={4} />}>
          {null}
        </Skeleton>
      </section>
    );
  }
  if (list.isError && !pages.length) {
    return (
      <div className="flex flex-1 flex-col">
        <ListFailed retry={() => void list.refetch()} />
      </div>
    );
  }
  if (!pages.length) {
    if (props.label) return null;
    return (
      <div className="flex flex-1 flex-col">
        <EmptyState figure="drawer" title="No Pages Yet" />
      </div>
    );
  }
  return (
    <section aria-label={props.label ?? "Pages"} className="flex flex-col gap-2">
      {props.label && <h2 className="px-4 text-sm text-muted-foreground">{props.label}</h2>}
      <GridList aria-label={props.label ?? "Pages"} layout="grid" items={pages} className={CARDS}>
        {(node) => <PageCard node={node} />}
      </GridList>
      {list.hasNextPage && (
        <Button
          size="sm"
          intent="outline"
          className="ms-4 self-start"
          isPending={list.isFetchingNextPage}
          onPress={() => void list.fetchNextPage()}
        >
          Show More
        </Button>
      )}
    </section>
  );
}

function PageCard(props: { node: StorageNode }) {
  const { node } = props;
  const { href } = useWorkspacePaths();
  const path = pagePath(driveOf(node), node.id);
  const menu = usePageRowMenu(node, path, "");
  return (
    <GridListItem
      id={node.id}
      href={href(path)}
      textValue={node.name}
      className="flex-col items-stretch rounded-xl p-1.5 transition-[background-color,scale] duration-150 ease-out hover:bg-hover active:scale-[.99] motion-reduce:transition-none"
    >
      {menu.dialogs}
      <div {...menu.props} className="flex flex-col gap-2">
        <div className="relative aspect-square overflow-hidden rounded-lg border bg-surface">
          <FilePage
            node={node}
            type={fileType(node.name, node.mimeType)}
            url={storageFileUrl(node.id)}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1 ps-0.5">
          <span className="truncate text-sm">{node.name}</span>
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {ago(node.updatedAt)}
          </span>
        </div>
      </div>
    </GridListItem>
  );
}
