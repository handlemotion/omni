import { createFileRoute } from "@tanstack/react-router";
import { FileList } from "../../../../components/storage/file-list.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { storageListQuery } from "../../../../lib/storage.ts";

export const Route = createFileRoute("/_authed/$workspace/files/shared/$folderId")({
  validateSearch: filesSearch,
  loader: ({ context, params }) =>
    void context.queryClient.prefetchInfiniteQuery(
      storageListQuery({ parentId: params.folderId }, "drive"),
    ),
  component: Folder,
});

function Folder() {
  const { folderId } = Route.useParams();
  return <FileList key={folderId} drive={SHARED} folderId={folderId} />;
}

const SHARED = { space: "shared" } as const;
