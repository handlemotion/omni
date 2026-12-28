import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { prefetchThreads } from "../../../../lib/accounts.ts";
import { isUnreadView } from "../../../../lib/thread-filters.ts";
import { inboxSearch } from "../../../../lib/search-params.ts";
import { GoogleReconnectNotice } from "../../../../components/inbox/google-reconnect-notice.tsx";
import { NoInboxes } from "../../../../components/inbox/no-inboxes.tsx";
import { ThreadList } from "../../../../components/inbox/thread-list.tsx";
import { useLabels } from "../../../../hooks/use-labels.ts";
import { useMailboxes } from "../../../../hooks/use-mail.ts";

export const Route = createFileRoute("/_authed/$workspace/mail/inbox")({
  validateSearch: inboxSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => prefetchThreads(context.queryClient, { view: "inbox", ...deps }),
  component: Inbox,
});

const LANE_TITLES: Partial<Record<string, string>> = {
  needs_reply: "Needs reply",
  waiting_on_them: "Awaiting reply",
};

function Inbox() {
  const search = Route.useSearch();
  const router = useRouter();
  const { workspace } = Route.useParams();
  const href = useCallback(
    (threadId: string) =>
      router.buildLocation({
        to: "/$workspace/mail/inbox/$threadId",
        params: { workspace, threadId },
        search,
      }).href,
    [router, workspace, search],
  );
  const mailboxes = useMailboxes().data;
  const labelName = useLabels().data?.find((label) => label.id === search.label)?.name;
  const filter = { view: "inbox" as const, ...search };
  const inbox = isUnreadView(filter) ? "Unread" : "Inbox";
  return (
    <ThreadList
      title={labelName ?? ((search.lane && LANE_TITLES[search.lane]) || inbox)}
      filter={filter}
      href={href}
      afterHeader={<GoogleReconnectNotice />}
      empty={mailboxes?.length === 0 ? <NoInboxes /> : undefined}
    >
      <Outlet />
    </ThreadList>
  );
}
