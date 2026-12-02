import { useInfiniteQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Collection } from "react-aria-components/Collection";
import { GridListLoadMoreItem } from "react-aria-components/GridList";
import { Skeleton } from "skullet/react";
import { EmptyState } from "@/components/empty/empty-state";
import { IconFileText } from "@/components/icons/central";
import { ListFailed } from "@/components/inbox/thread-list";
import { SidebarTreeBones } from "@/components/shell/sidebar-tree-row";
import { Button } from "@/components/ui/button";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { useNewDoc } from "@/hooks/use-new-doc.ts";
import { storagePagesQuery } from "@/lib/storage.ts";
import { useStorageHref, useDriveLabel } from "../storage/file-list.tsx";
import { storageErrorToast } from "../storage/storage-errors.ts";
import { StorageFrame } from "../storage/storage-frame.tsx";

export function PagesHome({ teamspaceId }: { teamspaceId: string }) {
  const drive = { teamspaceId };
  const title = useDriveLabel(drive);
  const href = useStorageHref(true);
  const navigate = useNavigate();
  const list = useInfiniteQuery(storagePagesQuery(teamspaceId));
  const pages = list.data?.pages.flatMap(({ nodes }) => nodes) ?? [];
  const page = useNewDoc(drive, undefined, (node) => void navigate({ href: href(drive, node.id) }));
  return (
    <StorageFrame
      title={<h1 className="truncate text-md">{title}</h1>}
      actions={
        <Button
          size="sm"
          intent="primary"
          isPending={page.isPending}
          onPress={() =>
            page.mutate(undefined, {
              onError: (error) => storageErrorToast(error, "The page was not created"),
            })
          }
        >
          New Page
        </Button>
      }
    >
      {list.isPending ? (
        <Skeleton loading label="Loading Pages" skeleton={<SidebarTreeBones depth={0} />}>
          {null}
        </Skeleton>
      ) : list.isError && !pages.length ? (
        <ListFailed retry={() => void list.refetch()} />
      ) : pages.length ? (
        <GridList aria-label="Pages" className="min-h-0 flex-1 overflow-y-auto px-2.5">
          <Collection items={pages}>
            {(node) => (
              <GridListItem
                id={node.id}
                href={href(drive, node.id)}
                textValue={node.name}
                className="h-12 gap-3 rounded-lg px-2 hover:bg-hover"
              >
                <IconFileText className="size-icon shrink-0 text-muted-foreground" />
                <span className="truncate">{node.name}</span>
              </GridListItem>
            )}
          </Collection>
          <GridListLoadMoreItem
            onLoadMore={list.hasNextPage ? () => void list.fetchNextPage() : undefined}
            isLoading={list.isFetchingNextPage}
          />
        </GridList>
      ) : (
        <div className="flex flex-1 flex-col">
          <EmptyState figure="drawer" title="No Pages Yet" />
        </div>
      )}
    </StorageFrame>
  );
}
