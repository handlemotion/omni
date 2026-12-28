import { useNavigate } from "@tanstack/react-router";
import { EmptyState } from "@/components/empty/empty-state";
import { Button } from "@/components/ui/button";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { runShortcut } from "@/hooks/use-shortcuts.ts";
import { activeCount, isUnreadView } from "@/lib/thread-filters.ts";
import type { ThreadFilter, ThreadView } from "@/lib/types.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";

const VIEW_TEXT: Record<ThreadView, { title: string; description?: string }> = {
  inbox: { title: "Inbox zero", description: "You're all caught up. New mail lands here." },
  archive: { title: "Nothing archived", description: "Threads you archive are kept here." },
  all: {
    title: "No mail yet",
    description: "Mail from your connected accounts shows up here once it syncs.",
  },
  sent: { title: "Nothing sent yet" },
  trash: { title: "Trash is empty" },
  spam: { title: "No spam" },
};

const LANE_TEXT: Partial<Record<string, { title: string; description: string }>> = {
  needs_reply: {
    title: "Nothing needs a reply",
    description: "Threads waiting on an answer from you show up here.",
  },
  waiting_on_them: {
    title: "Not waiting on anyone",
    description: "Threads where you're waiting on someone else's reply show up here.",
  },
};

const FILTERED_TEXT: { title: string; description?: string } = { title: "Nothing matches" };

const UNREAD_TEXT: { title: string; description?: string } = { title: "Nothing unread" };

const LABEL_TEXT: { title: string; description?: string } = { title: "Nothing in this view" };

const VIEW_PATH = {
  inbox: "/$workspace/mail/inbox",
  archive: "/$workspace/mail/archive",
  all: "/$workspace/mail/inbox",
  sent: "/$workspace/mail/sent",
  trash: "/$workspace/mail/trash",
  spam: "/$workspace/mail/spam",
} as const satisfies Record<ThreadView, string>;

/** An empty thread list (Inbox, a label, Archive). */
export function ThreadListEmpty(props: { filter: ThreadFilter }) {
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  const { view, lane, label } = props.filter;
  const others = activeCount({ ...props.filter, unread: undefined });
  const text =
    isUnreadView(props.filter) && !others
      ? UNREAD_TEXT
      : activeCount(props.filter)
        ? FILTERED_TEXT
        : label
          ? LABEL_TEXT
          : (view === "inbox" && lane && LANE_TEXT[lane]) || VIEW_TEXT[view];
  const filtered = !!(lane || label || activeCount(props.filter));
  const clear = () => void navigate({ to: VIEW_PATH[view], params: { workspace }, search: {} });
  const next =
    view === "all" || view === "inbox"
      ? { label: "Compose", go: () => openCompose() }
      : {
          label: "Go to Inbox",
          go: () =>
            void navigate({
              to: "/$workspace/mail/inbox",
              params: { workspace },
              search: {},
            }),
        };
  return (
    <EmptyState
      figure={view === "archive" ? "cabinet" : "drawer"}
      title={text.title}
      description={text.description}
    >
      {filtered && (
        <Button size="sm" onPress={clear}>
          Clear filters
        </Button>
      )}
      <Button size="sm" intent={filtered ? "outline" : "primary"} onPress={next.go}>
        {next.label}
      </Button>
    </EmptyState>
  );
}

/** No search results: change the search, or widen it past one inbox. */
export function SearchEmpty(props: { q: string; mailbox?: string | undefined }) {
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  return (
    <EmptyState
      figure="loupe"
      title="No matches"
      description={`Nothing matches “${props.q}”. Try fewer words, a sender, or a date.`}
    >
      <Button size="sm" onPress={() => runShortcut("search")}>
        Edit search
      </Button>
      {props.mailbox ? (
        <Button
          size="sm"
          intent="outline"
          onPress={() =>
            void navigate({
              to: "/$workspace/mail/search",
              params: { workspace },
              search: { q: props.q },
            })
          }
        >
          Search all inboxes
        </Button>
      ) : null}
    </EmptyState>
  );
}
