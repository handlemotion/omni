import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { prefetchThreads } from "../../../../lib/accounts.ts";
import { listSearch } from "../../../../lib/search-params.ts";
import { ThreadList } from "../../../../components/inbox/thread-list.tsx";

export const Route = createFileRoute("/_authed/$workspace/mail/sent")({
  validateSearch: listSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => prefetchThreads(context.queryClient, { view: "sent", ...deps }),
  component: SentMail,
});

function SentMail() {
  const search = Route.useSearch();
  const router = useRouter();
  const { workspace } = Route.useParams();
  const href = useCallback(
    (threadId: string) =>
      router.buildLocation({
        to: "/$workspace/mail/sent/$threadId",
        params: { workspace, threadId },
        search,
      }).href,
    [router, workspace, search],
  );
  return (
    <ThreadList title="Sent" filter={{ view: "sent", ...search }} href={href}>
      <Outlet />
    </ThreadList>
  );
}
