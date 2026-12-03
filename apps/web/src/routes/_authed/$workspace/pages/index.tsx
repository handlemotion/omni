import { createFileRoute } from "@tanstack/react-router";
import { PagesHome } from "../../../../components/pages/pages-home.tsx";
import { PagesNoSpaces } from "../../../../components/pages/page-folder.tsx";
import { useTeamspaces } from "../../../../hooks/use-storage.ts";
import { pagesHomeSearch } from "../../../../lib/search-params.ts";
import { storageTeamspacesQuery } from "../../../../lib/storage-teamspaces.ts";

/** `/pages`: every page in the member's spaces, and with no space the way to make one. */
export const Route = createFileRoute("/_authed/$workspace/pages/")({
  validateSearch: pagesHomeSearch,
  loader: ({ context }) => context.queryClient.ensureQueryData(storageTeamspacesQuery()),
  component: Pages,
});

function Pages() {
  const { teamspaces } = useTeamspaces();
  return teamspaces.some((teamspace) => teamspace.role !== null) ? (
    <PagesHome />
  ) : (
    <PagesNoSpaces />
  );
}
