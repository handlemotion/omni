import { isOmniDoc } from "@omni/docs/file";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { Skeleton } from "skullet/react";
import { IconArrowUpRight, IconDownload, IconFolder } from "@/components/icons/central";
import { EmptyState } from "@/components/empty/empty-state";
import { ListFailed } from "@/components/inbox/thread-list";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { GridList } from "@/components/ui/grid-list";
import { Heading } from "@/components/ui/heading";
import { useFavorites } from "@/hooks/use-storage-favorites.ts";
import { downloadFile } from "@/lib/download.ts";
import { driveOf, type StorageNode } from "@/lib/storage.ts";
import { storageRecentQuery } from "@/lib/storage-find.ts";
import { storageFileUrl } from "@/lib/urls.ts";
import { useFavoriteItem } from "./favorite-item.ts";
import { useNodeHref } from "./favorites.tsx";
import { FileCard, FileCardBones } from "./file-card.tsx";
import { useStorageHref } from "@/hooks/use-storage-href.ts";
import { NodeMenu } from "./node-menu.tsx";
import { StorageFrame } from "./storage-frame.tsx";
import { UploadsPanel } from "./uploads-panel.tsx";

const RECENT_ON_HOME = 12;

const CARDS = "grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-3 gap-y-4 px-2.5";

/** Drive's home: the member's Favorites, then the files changed last in their spaces. */
export function DriveHome() {
  const favorites = useFavorites();
  const recent = useQuery(storageRecentQuery("drive"));
  const latest = (recent.data ?? []).slice(0, RECENT_ON_HOME);
  const pending = favorites.isPending || recent.isPending;
  const failed = favorites.isError || recent.isError;
  const retry = () => {
    void favorites.refetch();
    void recent.refetch();
  };
  const all = [...favorites.nodes, ...latest];
  return (
    <StorageFrame title={<Heading className="truncate text-md">Home</Heading>}>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <div className="flex min-h-full flex-col gap-8 pt-2 pb-6">
          {pending ? (
            <Skeleton loading label="Loading Home" skeleton={<FileCardBones count={12} />}>
              {null}
            </Skeleton>
          ) : failed && !all.length ? (
            <div className="flex flex-1 flex-col">
              <ListFailed retry={retry} />
            </div>
          ) : !all.length ? (
            <div className="flex flex-1 flex-col">
              <EmptyState figure="drawer" title="No files yet" />
            </div>
          ) : (
            <HomeMenu nodes={all}>
              <Shelf label="Favorites" nodes={favorites.nodes} />
              <Shelf label="Recent" nodes={latest} />
            </HomeMenu>
          )}
        </div>
      </div>
      <UploadsPanel />
    </StorageFrame>
  );
}

function useHomeMenu() {
  const navigate = useNavigate();
  const nodeHref = useNodeHref();
  const href = useStorageHref();
  const favorite = useFavoriteItem();
  return useCallback(
    (node: StorageNode) => {
      const folder = href(driveOf(node), node.parentId ?? undefined);
      return [
        {
          icon: IconArrowUpRight,
          label: "Open",
          onAction: () => void navigate({ href: nodeHref(node) }),
        },
        ...(node.kind === "file"
          ? [
              {
                icon: IconFolder,
                label: "Show in folder",
                onAction: () => void navigate({ href: folder }),
              },
            ]
          : []),
        ...(node.kind === "file" && !isOmniDoc(node.mimeType)
          ? [
              {
                icon: IconDownload,
                label: "Download",
                onAction: () => downloadFile(storageFileUrl(node.id)),
              },
            ]
          : []),
        favorite(node),
      ] satisfies SettingsRowMenuItem[];
    },
    [favorite, href, navigate, nodeHref],
  );
}

function HomeMenu(props: { nodes: StorageNode[]; children: React.ReactNode }) {
  const menu = useHomeMenu();
  return (
    <NodeMenu nodes={props.nodes} menu={menu}>
      <div className="flex flex-col gap-8">{props.children}</div>
    </NodeMenu>
  );
}

function Shelf(props: { label: string; nodes: StorageNode[] }) {
  const menu = useHomeMenu();
  const href = useNodeHref();
  if (!props.nodes.length) return null;
  return (
    <section aria-label={props.label} className="flex flex-col gap-2">
      <h2 className="px-4 text-sm text-muted-foreground">{props.label}</h2>
      <GridList aria-label={props.label} layout="grid" items={props.nodes} className={CARDS}>
        {(node) => (
          <FileCard
            node={node}
            href={href(node)}
            url={storageFileUrl(node.id)}
            fileUrl={(each) => storageFileUrl(each.id)}
            menu={menu(node)}
          />
        )}
      </GridList>
    </section>
  );
}
