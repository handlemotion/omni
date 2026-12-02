import { queryOptions } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";

/** What a search keeps besides the name: the team's drives only, files of one type. */
export interface StorageSearchFilter {
  drive?: "team";
  type?: string;
  library?: "drive" | "pages";
}

/** Files and folders whose name holds `q`, folders first, narrowed by `filter` before the limit. */
export const storageSearchQuery = (q: string, filter?: StorageSearchFilter) =>
  queryOptions({
    queryKey: keys.storageSearch(q, filter),
    queryFn: ({ signal }) =>
      call(api.storage.search.$get({ query: { q, ...filter } }, { init: { signal } })),
    enabled: q.trim().length > 0,
  });

/** The files changed most recently in the member's spaces and drives, newest first. */
export const storageRecentQuery = (library?: "drive" | "pages") =>
  queryOptions({
    queryKey: keys.storageRecent(library),
    queryFn: ({ signal }) =>
      call(api.storage.recent.$get({ query: library ? { library } : {} }, { init: { signal } })),
    select: (data) => data.nodes,
  });

/** The member's private Drafts folder: what they make outside any space. Made on first ask. */
export const storageDraftsQuery = () =>
  queryOptions({
    queryKey: keys.storageDrafts(),
    queryFn: ({ signal }) => call(api.storage.drafts.$get(undefined, { init: { signal } })),
    select: (data) => data.folderId,
    staleTime: Infinity,
  });
