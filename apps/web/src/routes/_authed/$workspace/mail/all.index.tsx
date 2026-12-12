import { createFileRoute, redirect } from "@tanstack/react-router";

/** All mail folded into the Inbox; old links land there. */
export const Route = createFileRoute("/_authed/$workspace/mail/all/")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/$workspace/mail/inbox", params: { workspace: params.workspace } });
  },
});
