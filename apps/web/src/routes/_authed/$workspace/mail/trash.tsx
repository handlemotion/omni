import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { prefetchThreads } from "../../../../lib/accounts.ts";
import { listSearch } from "../../../../lib/search-params.ts";
import { ThreadList } from "../../../../components/inbox/thread-list.tsx";

export const Route = createFileRoute("/_authed/$workspace/mail/trash")({
  validateSearch: listSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => prefetchThreads(context.queryClient, { view: "trash", ...deps }),
  component: TrashMail,
});

function TrashMail() {
  const search = Route.useSearch();
  const router = useRouter();
  const { workspace } = Route.useParams();
  return (
    <ThreadList
      title="Trash"
      filter={{ view: "trash", ...search }}
      href={(threadId) =>
        router.buildLocation({
          to: "/$workspace/mail/trash/$threadId",
          params: { workspace, threadId },
          search,
        }).href
      }
    >
      <Outlet />
    </ThreadList>
  );
}
