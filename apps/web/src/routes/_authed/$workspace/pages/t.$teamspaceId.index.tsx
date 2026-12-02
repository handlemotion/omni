import { createFileRoute } from "@tanstack/react-router";
import { PagesHome } from "../../../../components/pages/pages-home.tsx";
import { filesSearch } from "../../../../lib/search-params.ts";
import { storagePagesQuery } from "../../../../lib/storage.ts";

export const Route = createFileRoute("/_authed/$workspace/pages/t/$teamspaceId/")({
  validateSearch: filesSearch,
  loader: ({ context, params }) =>
    void context.queryClient.prefetchInfiniteQuery(storagePagesQuery(params.teamspaceId)),
  component: Teamspace,
});

function Teamspace() {
  const { teamspaceId } = Route.useParams();
  return <PagesHome key={teamspaceId} teamspaceId={teamspaceId} />;
}
