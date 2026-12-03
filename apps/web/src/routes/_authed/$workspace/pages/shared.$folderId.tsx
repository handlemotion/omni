import { createFileRoute } from "@tanstack/react-router";
import { PageFolder } from "../../../../components/pages/page-folder.tsx";
import { pageSearch } from "../../../../lib/search-params.ts";
import { loadLibraryFolder } from "../../../../lib/storage-routes.ts";

export const Route = createFileRoute("/_authed/$workspace/pages/shared/$folderId")({
  validateSearch: pageSearch,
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
  return <PageFolder key={folderId} drive={SHARED} folderId={folderId} />;
}

const SHARED = { space: "shared" } as const;
