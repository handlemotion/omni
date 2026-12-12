import { createFileRoute, redirect } from "@tanstack/react-router";
import { drivePlaceOfPages } from "../../../../lib/pages.ts";
import { workspaceHref } from "../../../../lib/workspaces.ts";

/** Pages is gone: an old Pages link opens its place in Drive. */
export const Route = createFileRoute("/_authed/$workspace/pages/$")({
  beforeLoad: ({ params, location }) => {
    throw redirect({
      href: workspaceHref(
        params.workspace,
        drivePlaceOfPages(params._splat, location.search as Record<string, unknown>),
      ),
      replace: true,
    });
  },
});
