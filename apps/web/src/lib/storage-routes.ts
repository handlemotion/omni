import type { QueryClient } from "@tanstack/react-query";
import { storageListQuery } from "./storage.ts";

/**
 * A Drive folder route's loader: starts reading the folder (a page included, with what is filed
 * under it) so it shows without a wait. A folder that cannot be read is left to the route, which
 * shows why.
 */
export async function loadLibraryFolder(client: QueryClient, at: { folderId: string }) {
  await client
    .ensureInfiniteQueryData(storageListQuery({ parentId: at.folderId }))
    .catch(() => null);
}
