import { isOmniDoc } from "@omni/docs/file";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import type { FolderSource } from "@/components/storage/folder-view.tsx";
import { storageNodeQuery } from "@/lib/storage-comments.ts";
import { driveKey, driveOf, type StorageNode, type StoragePlace } from "@/lib/storage.ts";
import { useOptimisticSearch } from "./use-optimistic-search.ts";

export type OpenPage = (node: StorageNode, replace?: boolean) => void;

export interface OpenFile {
  id: string | undefined;
  node: StorageNode | undefined;
  previous: StorageNode | undefined;
  next: StorageNode | undefined;
  /** Opens a file (`replace` while stepping, so Back closes the preview), or closes it. */
  select: (id: string | null, replace?: boolean) => void;
}

const COMMENTS = ["comments"] as const;

export function useOpenFile(
  list: FolderSource["list"],
  place: StoragePlace | undefined,
  openPage: OpenPage | undefined,
) {
  const { nodes } = list;
  const [file, select] = useOptimisticSearch("file", COMMENTS);
  useLoadUntilFound(list, file);
  const direct = useDeepLinkedFile(nodes, file, place);
  const open = useMemo(() => {
    const files = nodes.filter((n) => n.kind === "file");
    const at = file ? files.findIndex((n) => n.id === file) : -1;
    return {
      id: file,
      node: files[at] ?? direct,
      previous: at > 0 ? files[at - 1] : undefined,
      next: at >= 0 ? files[at + 1] : undefined,
      select: (id: string | null, replace?: boolean) => {
        const node = openPage && nodes.find((each) => each.id === id);
        if (node && isOmniDoc(node.mimeType)) openPage(node, replace);
        else select(id, replace);
      },
    };
  }, [nodes, file, select, direct, openPage]);
  const native = openPage && open.node && isOmniDoc(open.node.mimeType) ? open.node : undefined;
  useEffect(() => {
    if (native) openPage?.(native, true);
  }, [native, openPage]);
  return native ? { ...open, node: undefined } : open;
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

export function useLoadUntilFound(list: FolderSource["list"], id: string | undefined) {
  const { nodes, hasNextPage, isFetchingNextPage, fetchNextPage } = list;
  const loaded = !id || nodes.some((n) => n.id === id);
  useEffect(() => {
    if (!loaded && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [loaded, hasNextPage, isFetchingNextPage, fetchNextPage]);
}
