import { createFileRoute, Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";
import { EmptyState } from "../../../../components/empty/empty-state.tsx";
import { List, ListFailed, type ListRow } from "../../../../components/inbox/thread-list.tsx";
import { useAccounts } from "../../../../hooks/use-accounts.ts";
import { useDrafts } from "../../../../hooks/use-compose.ts";
import { openCompose } from "../../../../hooks/use-compose-pane.ts";
import { draftsQuery } from "../../../../lib/compose.ts";
import { draftsSearch } from "../../../../lib/search-params.ts";

export const Route = createFileRoute("/_authed/$workspace/mail/drafts")({
  validateSearch: draftsSearch,
  loader: ({ context }) => void context.queryClient.prefetchQuery(draftsQuery({})),
  component: Drafts,
});

const NEW = "new:";

function Drafts() {
  const search = Route.useSearch();
  const router = useRouter();
  const { workspace } = Route.useParams();
  const navigate = Route.useNavigate();
  const { data: drafts, isPending, isError, isSuccess, refetch } = useDrafts(undefined);
  const { filter } = useAccounts();

  const rows = useMemo(() => {
    const seen = new Set<string>();
    return (drafts ?? []).flatMap((draft) => {
      if (filter && !filter.includes(draft.mailboxId)) return [];
      const id = draft.threadId ?? `${NEW}${draft.id}`;
      if (seen.has(id)) {
        const result: ListRow[] = [];
        return result;
      }
      seen.add(id);
      const result: ListRow[] = [
        {
          id,
          sender: draft.to.map((a) => a.name || a.address).join(", "),
          subject: draft.subject || draft.threadSubject || "",
          snippet: draft.bodyText.replace(/\s+/g, " ").trim().slice(0, 200),
          unread: false,
        },
      ];
      return result;
    });
  }, [drafts, filter]);

  const opened = search.draft && drafts?.find((d) => d.id === search.draft);
  useEffect(() => {
    if (!opened) return;
    openCompose({ draft: opened });
    void navigate({ search: ({ draft: _draft, ...rest }) => rest, replace: true });
  }, [opened, navigate]);

  return (
    <List
      title="Drafts"
      rows={rows}
      rowMenu={false}
      loading={isPending}
      empty={
        isError ? (
          <ListFailed retry={() => void refetch()} />
        ) : isSuccess ? (
          <EmptyState figure="drawer" title="No drafts" />
        ) : undefined
      }
      href={(id) =>
        id.startsWith(NEW)
          ? router.buildLocation({
              to: "/$workspace/mail/drafts",
              params: { workspace },
              search: { ...search, draft: id.slice(NEW.length) },
            }).href
          : router.buildLocation({
              to: "/$workspace/mail/drafts/$threadId",
              params: { workspace, threadId: id },
              search: {},
            }).href
      }
    >
      <Outlet />
    </List>
  );
}
