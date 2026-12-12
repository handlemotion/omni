import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authed/$workspace/mail/all/$threadId")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/$workspace/mail/inbox/$threadId",
      params: { workspace: params.workspace, threadId: params.threadId },
    });
  },
});
