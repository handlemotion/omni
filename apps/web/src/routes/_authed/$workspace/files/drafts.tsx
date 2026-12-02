import { createFileRoute, redirect } from "@tanstack/react-router";
import { filesSearch } from "../../../../lib/search-params.ts";

export const Route = createFileRoute("/_authed/$workspace/files/drafts")({
  validateSearch: filesSearch,
  beforeLoad: ({ params, search }) => {
    throw redirect({ to: "/$workspace/pages/drafts", params, search });
  },
});
