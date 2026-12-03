import { createFileRoute } from "@tanstack/react-router";
import { DriveHome } from "../../../../components/storage/drive-home.tsx";
import { listSearch } from "../../../../lib/search-params.ts";
import { storageFavoritesQuery } from "../../../../lib/storage-favorites.ts";
import { storageRecentQuery } from "../../../../lib/storage-find.ts";

export const Route = createFileRoute("/_authed/$workspace/files/home")({
  validateSearch: listSearch,
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(storageFavoritesQuery());
    void context.queryClient.prefetchQuery(storageRecentQuery("drive"));
  },
  component: DriveHome,
});
