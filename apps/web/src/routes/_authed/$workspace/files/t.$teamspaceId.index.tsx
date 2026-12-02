import { createFileRoute } from "@tanstack/react-router";
import { PagesHome } from "../../../../components/storage/pages-home.tsx";
import { FileList } from "../../../../components/storage/file-list.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { storageListQuery, storagePagesQuery } from "../../../../lib/storage.ts";

export const Route = createFileRoute("/_authed/$workspace/files/t/$teamspaceId/")({
  validateSearch: filesSearch,
  loaderDeps: ({ search: { view, file, comments } }) => ({
    files: view === "files" || !!file || !!comments,
  }),
  loader: ({ context, params, deps }) =>
    void context.queryClient.prefetchInfiniteQuery(
      deps.files
        ? storageListQuery({ teamspaceId: params.teamspaceId })
        : storagePagesQuery(params.teamspaceId),
    ),
  component: Teamspace,
});

function Teamspace() {
  const { teamspaceId } = Route.useParams();
  const { view, file, comments } = Route.useSearch();
  return view === "files" || file || comments ? (
    <FileList key={teamspaceId} drive={{ teamspaceId }} />
  ) : (
    <PagesHome key={teamspaceId} teamspaceId={teamspaceId} />
  );
}
