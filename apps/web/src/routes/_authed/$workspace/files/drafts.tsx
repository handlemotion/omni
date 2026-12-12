import { createFileRoute, redirect } from "@tanstack/react-router";
import { filesSearch } from "../../../../lib/search-params.ts";
import { storageDraftsQuery } from "../../../../lib/storage-find.ts";
import { drivePath } from "../../../../lib/storage.ts";
import { workspaceHref } from "../../../../lib/workspaces.ts";

/** The member's private Drafts: its folder in My files. */
export const Route = createFileRoute("/_authed/$workspace/files/drafts")({
  validateSearch: filesSearch,
  loader: async ({ context, params, location }) => {
    const { folderId } = await context.queryClient.ensureQueryData(storageDraftsQuery());
    const query = new URLSearchParams(
      Object.entries(location.search).filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    const path = drivePath({ space: "personal" }, folderId);
    throw redirect({
      href: workspaceHref(params.workspace, query.size ? `${path}?${query}` : path),
      replace: true,
    });
  },
});
