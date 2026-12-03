import { createFileRoute, redirect } from "@tanstack/react-router";
import { filesSearch } from "../../../../lib/search-params.ts";

/** A space has no page of its own: its link opens the Pages home on its pages. */
export const Route = createFileRoute("/_authed/$workspace/pages/t/$teamspaceId/")({
  validateSearch: filesSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: "/$workspace/pages",
      params: { workspace: params.workspace },
      search: { mailbox: search.mailbox, space: params.teamspaceId },
      replace: true,
    });
  },
});
