import { infiniteQueryOptions } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";
import { libraryPath, pageSize, type DriveRoot } from "./storage.ts";

/** Pages' home: every page in the member's spaces. */
export const PAGES_HOME = "/pages";

/** The member's private Drafts, where a page goes with no space on screen. */
export const DRAFTS_PATH = "/pages/drafts";

/** Where a page, or a folder filed under one, opens; with no id, its space's pages on the home. */
export const pagePath = (drive: DriveRoot, id?: string) => libraryPath(PAGES_HOME, drive, id);

/** The home on one space's pages, or on all of them. */
export const pagesHomePath = (teamspaceId?: string) =>
  teamspaceId ? `${PAGES_HOME}?space=${encodeURIComponent(teamspaceId)}` : PAGES_HOME;

/** The page or attachment folder a place in the workspace shows, if it is one of Pages'. */
export function pageIdOf(place: string) {
  const [, module, kind, first, second] = place.split("/");
  if (`/${module}` !== PAGES_HOME) return undefined;
  const id = kind === "t" ? second : kind === "my" || kind === "shared" ? first : undefined;
  return id ? decodeURIComponent(id) : undefined;
}

/** The space a Pages place is in (`/pages/t/<space>/…`), if it names one. */
export function pageSpaceOf(place: string) {
  const [, module, kind, space] = place.split("/");
  return `/${module}` === PAGES_HOME && kind === "t" && space
    ? decodeURIComponent(space)
    : undefined;
}

/** A space's top pages, wherever in its folders they are filed. */
export const storagePagesQuery = (teamspaceId: string) =>
  infiniteQueryOptions({
    queryKey: keys.storagePages({ teamspaceId }),
    queryFn: ({ pageParam, signal }) =>
      call(
        api.pages.spaces[":id"].$get(
          {
            param: { id: teamspaceId },
            query: { ...(pageParam ? { cursor: pageParam } : {}), limit: pageSize(pageParam) },
          },
          { init: { signal } },
        ),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
