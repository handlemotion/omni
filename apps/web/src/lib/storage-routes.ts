import { isOmniDoc } from "@omni/docs/file";
import type { QueryClient } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { pagePath } from "./pages.ts";
import { driveOf, drivePath, storageListQuery, type StorageFolderView } from "./storage.ts";
import { workspaceHref } from "./workspaces.ts";

/** The two modules that show storage folders. */
export type Library = "files" | "pages";

/** The module that shows a folder: Pages for a page and everything filed under one, else Drive. */
export const libraryOf = (folder: StorageFolderView) =>
  ((folder.inPages ?? isOmniDoc(folder.node.mimeType)) ? "pages" : "files") satisfies Library;

const PATHS = { files: drivePath, pages: pagePath } satisfies Record<Library, unknown>;

/**
 * A folder route's loader: reads the folder, and sends one the other module shows to that
 * module's URL for it before the route resolves, so nothing that follows the URL (the tab's
 * places, Back) ever keeps this module's URL for it. A folder that cannot be read is left to the
 * route, which shows why.
 */
export async function loadLibraryFolder(
  client: QueryClient,
  at: {
    workspace: string;
    folderId: string;
    library: Library;
    search: Record<string, unknown>;
    type?: "page" | "drive";
  },
) {
  const list = await client
    .ensureInfiniteQueryData(storageListQuery({ parentId: at.folderId }, at.type))
    .catch(() => null);
  const folder = list?.pages[0]?.folder;
  if (!folder || libraryOf(folder) === at.library) return;
  const query = new URLSearchParams(
    Object.entries(at.search).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  const path = PATHS[libraryOf(folder)](driveOf(folder.node), at.folderId);
  throw redirect({
    href: workspaceHref(at.workspace, query.size ? `${path}?${query}` : path),
    replace: true,
  });
}
