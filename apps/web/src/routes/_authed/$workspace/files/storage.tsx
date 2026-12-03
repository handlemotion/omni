import { createFileRoute } from "@tanstack/react-router";
import { StorageBreakdownPage } from "../../../../components/storage/storage-breakdown.tsx";
import { storageBreakdownQuery } from "../../../../lib/storage-favorites.ts";
import { storageUsageQuery } from "../../../../lib/storage.ts";

export const Route = createFileRoute("/_authed/$workspace/files/storage")({
  loader: ({ context }) => {
    void context.queryClient.prefetchQuery(storageBreakdownQuery());
    void context.queryClient.prefetchQuery(storageUsageQuery());
  },
  component: StorageBreakdownPage,
});
