import { createFileRoute } from "@tanstack/react-router";
import { DriveFolder } from "../../../../components/storage/drive-folder.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { loadLibraryFolder } from "../../../../lib/storage-routes.ts";

export const Route = createFileRoute("/_authed/$workspace/files/my/$folderId")({
  validateSearch: filesSearch,
  loader: ({ context, params }) =>
    loadLibraryFolder(context.queryClient, { folderId: params.folderId }),
  component: Folder,
});

function Folder() {
  const { folderId } = Route.useParams();
  return <DriveFolder key={folderId} drive={PERSONAL} folderId={folderId} />;
}

const PERSONAL = { space: "personal" } as const;
