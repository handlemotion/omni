import { createFileRoute } from "@tanstack/react-router";
import { PagesDrafts } from "../../../../components/pages/page-folder.tsx";
import { pageSearch } from "../../../../lib/search-params.ts";
import { storageDraftsQuery } from "../../../../lib/storage-find.ts";
import { storageListQuery } from "../../../../lib/storage.ts";

export const Route = createFileRoute("/_authed/$workspace/pages/drafts")({
  validateSearch: pageSearch,
  loader: async ({ context }) => {
    const { folderId } = await context.queryClient.ensureQueryData(storageDraftsQuery());
    void context.queryClient.prefetchInfiniteQuery(
      storageListQuery({ parentId: folderId }, "page"),
    );
    return { folderId };
  },
  component: Drafts,
});

function Drafts() {
  const { folderId } = Route.useLoaderData();
  return <PagesDrafts key={folderId} folderId={folderId} />;
}
