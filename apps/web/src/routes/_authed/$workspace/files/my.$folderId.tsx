import { createFileRoute } from "@tanstack/react-router";
import { DriveFolder } from "../../../../components/storage/drive-folder.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { loadLibraryFolder } from "../../../../lib/storage-routes.ts";

export const Route = createFileRoute("/_authed/$workspace/files/my/$folderId")({
  validateSearch: filesSearch,
  loader: ({ context, params, location }) =>
    loadLibraryFolder(context.queryClient, {
      workspace: params.workspace,
      folderId: params.folderId,
      library: "files",
      search: location.search,
      type: "drive",
    }),
  component: Folder,
});

function Folder() {
  const { folderId } = Route.useParams();
  return <DriveFolder key={folderId} drive={PERSONAL} folderId={folderId} />;
}

const PERSONAL = { space: "personal" } as const;
