import { mailboxName, type Mailbox, type ThreadSummary } from "@omni/client";
import type { ViewToken } from "@shopify/flash-list";
import { Link } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { IconInbox } from "@/components/icons.ts";
import { InfiniteList } from "@/components/ui/infinite-list.tsx";
import { SectionHeading } from "@/components/ui/section-heading.tsx";
import {
  MAIL_PAGES,
  bySection,
  usePrefetchThread,
  useThreads,
  useWarmThreads,
  type MailPage,
} from "@/lib/mail.ts";
import { useArchive, useMarkUnread, useSpam, useTrash } from "@/lib/thread-actions.ts";
import { ThreadListSkeleton } from "./thread-list-skeleton.tsx";
import { ThreadRow } from "./thread-row.tsx";

const WARM_VISIBLE_LIMIT = 6;
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 30, minimumViewTime: 250 };

export interface ThreadListProps {
  page: MailPage;
  /** One of the member's own views: only what is filed under it. */
  label?: string;
  /** One mailbox, or every inbox the person can open. */
  mailboxId: string | undefined;
  mailboxes: Mailbox[];
  you: string;
  /** Room past the last row, for what floats over the list's bottom. */
  footerSpace?: number;
}

/**
 * A mail page's threads, newest first under a heading per day, older ones as you scroll, pull
 * to refresh. A tap zooms the row open into the conversation, warmed as the finger lands; a long
 * press peeks at it, with its actions in a menu: Mark as read or unread, Archive and Report spam;
 * Move to trash.
 */
export function ThreadList({
  page,
  label,
  mailboxId,
  mailboxes,
  you,
  footerSpace,
}: ThreadListProps) {
  const threads = useThreads(page, mailboxId, label);
  const actions = useRowActions();
  const prefetch = usePrefetchThread();
  const [visibleIds, setVisibleIds] = useState<string[]>([]);
  const topIds = useMemo(
    () => (threads.data ?? []).slice(0, WARM_VISIBLE_LIMIT).map((item) => item.id),
    [threads.data],
  );
  useWarmThreads(visibleIds.length > 0 ? visibleIds : topIds);
  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<ReturnType<typeof sections>[number]>[] }) => {
      const next: string[] = [];
      for (const token of viewableItems) {
        if (token.item.kind !== "row") continue;
        next.push(token.item.item.id);
        if (next.length >= WARM_VISIBLE_LIMIT) break;
      }
      if (next.length === 0) return;
      setVisibleIds((prev) =>
        prev.length === next.length && prev.every((id, i) => id === next[i]) ? prev : next,
      );
    },
    [],
  );
  const shared = useMemo(
    () =>
      new Map(
        mailboxId
          ? []
          : mailboxes.filter((m) => m.kind === "shared").map((m) => [m.id, mailboxName(m, you)]),
      ),
    [mailboxId, mailboxes, you],
  );
  const renderItem = useCallback(
    (row: ReturnType<typeof sections>[number]) =>
      row.kind === "heading" ? (
        <SectionHeading variant="group" label={row.label} />
      ) : (
        <Link
          href={{
            pathname: "/mail/thread/[id]",
            params: {
              id: row.item.id,
              page,
              ...(mailboxId ? { mailbox: mailboxId } : {}),
              ...(label ? { label } : {}),
            },
          }}
          asChild
        >
          <Link.Trigger withAppleZoom>
            <ThreadRow
              thread={{
                ...row.item,
                sender: row.item.latestFrom?.name || row.item.latestFrom?.address || "",
                senderAddress: row.item.latestFrom?.address,
              }}
              sharedInbox={shared.get(row.item.mailboxId)}
              onPressIn={() => prefetch(row.item.id)}
            />
          </Link.Trigger>
          <Link.Preview />
          <Link.Menu>
            <Link.Menu inline>
              <Link.MenuAction
                icon={row.item.unread ? "envelope.open" : "envelope.badge"}
                onPress={() => actions.read(row.item)}
              >
                {row.item.unread ? "Mark as read" : "Mark as unread"}
              </Link.MenuAction>
            </Link.Menu>
            <Link.Menu inline>
              {page === "archive" ? null : (
                <Link.MenuAction icon="archivebox" onPress={() => actions.archive(row.item)}>
                  Archive
                </Link.MenuAction>
              )}
              <Link.MenuAction
                icon={page === "spam" ? "tray" : "exclamationmark.octagon"}
                onPress={() => actions.spam(row.item, page !== "spam")}
              >
                {page === "spam" ? "Not spam" : "Report spam"}
              </Link.MenuAction>
            </Link.Menu>
            {page === "trash" ? null : (
              <Link.Menu inline>
                <Link.MenuAction icon="trash" destructive onPress={() => actions.trash(row.item)}>
                  Move to trash
                </Link.MenuAction>
              </Link.Menu>
            )}
          </Link.Menu>
        </Link>
      ),
    [page, mailboxId, label, shared, prefetch, actions],
  );
  return (
    <InfiniteList
      query={threads}
      rows={sections}
      keyOf={keyOf}
      typeOf={typeOf}
      icon={IconInbox}
      empty={label ? "Nothing here" : MAIL_PAGES[page].empty}
      skeleton={<ThreadListSkeleton />}
      footerSpace={footerSpace}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={VIEWABILITY_CONFIG}
      renderItem={renderItem}
    />
  );
}

const keyOf = (row: ReturnType<typeof sections>[number]) => row.id;
const typeOf = (row: ReturnType<typeof sections>[number]) => row.kind;

function useRowActions() {
  const read = useMarkUnread();
  const archive = useArchive();
  const spam = useSpam();
  const trash = useTrash();
  return useMemo(
    () => ({
      read: (thread: ThreadSummary) => read.mutate({ threadId: thread.id, read: thread.unread }),
      archive: (thread: ThreadSummary) => archive.mutate({ threadId: thread.id }),
      spam: (thread: ThreadSummary, into: boolean) =>
        spam.mutate({ threadId: thread.id, spam: into }),
      trash: (thread: ThreadSummary) => trash.mutate({ threadId: thread.id }),
    }),
    [read.mutate, archive.mutate, spam.mutate, trash.mutate],
  );
}

const sections = (threads: ThreadSummary[]) =>
  bySection(
    threads,
    (t) => t.id,
    (t) => t.lastMessageAt,
  );
