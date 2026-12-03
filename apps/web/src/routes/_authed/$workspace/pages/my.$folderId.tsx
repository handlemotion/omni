import { createFileRoute } from "@tanstack/react-router";
import { FileList } from "../../../../components/storage/file-list.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { loadLibraryFolder } from "../../../../lib/storage-routes.ts";

export const Route = createFileRoute("/_authed/$workspace/pages/my/$folderId")({
  validateSearch: filesSearch,
  loader: ({ context, params, location }) =>
    loadLibraryFolder(context.queryClient, {
      workspace: params.workspace,
      folderId: params.folderId,
      library: "pages",
      search: location.search,
    }),
  component: Folder,
});

function Folder() {
  const { folderId } = Route.useParams();
  return <FileList pages key={folderId} drive={PERSONAL} folderId={folderId} />;
}

const PERSONAL = { space: "personal" } as const;
