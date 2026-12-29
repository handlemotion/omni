import { mailboxName, type ThreadSummary } from "@omni/client";
import { useLocation, useNavigate, useParams } from "@tanstack/react-router";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import type { Selection } from "react-aria-components";
import { Collection } from "react-aria-components/Collection";
import { GridListLoadMoreItem } from "react-aria-components/GridList";
import { Virtualizer } from "react-aria-components/Virtualizer";
import { Skeleton } from "skullet/react";
import {
  DateHeader,
  RowBones,
  ThreadRow,
  type RowMailboxInfo,
} from "@/components/inbox/thread-row";
import { MailListLayout } from "@/components/inbox/list-layout";
import { ListSweepSlot } from "@/components/inbox/list-sweep";
import { nextThreadHref, OpenListContext } from "@/components/inbox/open-list";
import { ThreadFilterChips } from "@/components/inbox/thread-filter";
import { RowMenu } from "@/components/inbox/row-menu";
import { EmptyState } from "@/components/empty/empty-state";
import { ThreadListEmpty } from "@/components/inbox/list-empty";
import { Button } from "@/components/ui/button";
import { FluidHoverHighlight } from "@/components/ui/fluid-hover-highlight";
import { GridList, GridListSection } from "@/components/ui/grid-list";
import { Heading } from "@/components/ui/heading";
import { ResizeGrip, useStoredWidth } from "@/components/ui/resize-grip";
import { useAccounts } from "@/hooks/use-accounts.ts";
import { useFluidHoverList } from "@/hooks/use-fluid-hover-list";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMarkAllReadShortcut } from "@/hooks/use-mail-actions.ts";
import { useMailboxes, usePrefetchThread, useThreads, useWarmThreads } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useToday } from "@/hooks/use-today.ts";
import {
  useThreadListShortcuts,
  type ThreadListActions,
} from "@/hooks/use-thread-list-shortcuts.ts";
import { groupByDate } from "@/lib/date-groups.ts";
import { isUnreadView } from "@/lib/thread-filters.ts";
import { senderAddress, senderLabel } from "@/lib/threads.ts";
import type { ThreadFilter, ThreadView } from "@/lib/types.ts";

/** What a list row shows. Threads and search results both map to it. */
export interface ListRow {
  id: string;
  sender: string;
  /** Whose picture the row's avatar shows: the first sender's address. */
  senderAddress?: string | undefined;
  subject: string;
  snippet: string;
  unread: boolean;
  /** When the thread last heard from anyone: the row's time and its date group. */
  date?: string | undefined;
  /** Messages in the thread, shown after the subject when there is more than one. */
  count?: number | undefined;
  /** The mailbox the thread is in, marked quietly on the row when there is more than one. */
  mailboxId?: string | undefined;
  /** The thread's AI label (its lane, when triage was sure), shown as a pill before the subject. */
  lane?: string | null | undefined;
  /** Your own labels on the thread, by id: pills, and ticked in the row's Label menu. */
  labels?: string[] | undefined;
  /** The label this list is of, by id: every row has it, so none shows it as a pill. */
  listLabel?: string | undefined;
}

interface ListProps {
  title: string;
  /** Where a row opens. */
  href: (threadId: string) => string;
  /** The open thread, beside the list on the right (over all of it on a phone). */
  children?: ReactNode;
  afterHeader?: ReactNode;
  /** Under the header: what the list is narrowed by, as removable chips. */
  filterBar?: ReactNode;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  /** Rows under relative date headers (Today, Yesterday, ...), from each row's `date`. */
  grouped?: boolean;
}

/** One view's threads (inbox, a label, all mail...), loading more as it scrolls. */
export function ThreadList(props: ListProps & { filter: ThreadFilter }) {
  const { filter: mailboxes } = useAccounts();
  const filter: ThreadFilter = { ...props.filter, mailboxes };
  const {
    threads: loaded,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isPending,
    isError,
    isSuccess,
    refetch,
  } = useThreads(filter);
  const threads = useKeepOpen(loaded, !!props.filter.unread);
  const { lane, label } = props.filter;
  useMarkAllReadShortcut(filter, threads, hasNextPage);
  const listLabel = label ?? lane;
  const rows = useMemo(
    () => threads.map((thread) => toRow(thread, listLabel)),
    [threads, listLabel],
  );
  const loadMore = useMemo(
    () => (hasNextPage ? () => void fetchNextPage() : undefined),
    [hasNextPage, fetchNextPage],
  );
  return (
    <List
      grouped
      {...props}
      filterBar={
        <ThreadFilterChips
          filter={
            isUnreadView(props.filter) ? { ...props.filter, unread: undefined } : props.filter
          }
        />
      }
      empty={
        props.empty ??
        (isError ? (
          <ListFailed retry={() => void refetch()} />
        ) : isSuccess ? (
          <ThreadListEmpty filter={props.filter} />
        ) : undefined)
      }
      rows={rows}
      loading={isPending}
      shortcuts={{ view: props.filter.view, threads, loadMore }}
      loadMore={loadMore}
      isLoadingMore={isFetchingNextPage}
    />
  );
}

function useKeepOpen(threads: ThreadSummary[], unreadOnly: boolean) {
  const { threadId } = useParams({ strict: false });
  const [last, setLast] = useState<{ thread: ThreadSummary; at: number }>();
  const at = unreadOnly && threadId ? threads.findIndex((t) => t.id === threadId) : -1;
  const open = threads[at];
  if (open && (last?.thread !== open || last.at !== at)) setLast({ thread: open, at });
  const kept = unreadOnly && !open && last?.thread.id === threadId ? last : undefined;
  return useMemo(
    () => (kept ? threads.toSpliced(kept.at, 0, { ...kept.thread, unread: false }) : threads),
    [threads, kept],
  );
}

/** A list that failed to load, with the way to try again. */
export function ListFailed(props: { retry: () => void }) {
  return (
    <EmptyState figure="plug" title="This list didn't load">
      <Button size="sm" intent="outline" onPress={props.retry}>
        Try again
      </Button>
    </EmptyState>
  );
}

const rowCache = new WeakMap<ThreadSummary, ListRow>();

const toRow = (thread: ThreadSummary, listLabel: string | undefined) => {
  const cached = rowCache.get(thread);
  if (cached && cached.listLabel === listLabel) return cached;
  const result: ListRow = {
    id: thread.id,
    sender: senderLabel(thread),
    senderAddress: senderAddress(thread),
    subject: thread.subject,
    snippet: thread.snippet,
    unread: thread.unread,
    date: thread.lastMessageAt,
    count: thread.messageCount,
    mailboxId: thread.mailboxId,
    lane: thread.lane,
    labels: thread.labels,
    listLabel,
  };
  rowCache.set(thread, result);
  return result;
};

export function List(
  props: ListProps & {
    rows: ListRow[];
    /**
     * The rows are on their way: a skeleton stands in. Screens open before their data (route
     * loaders don't wait), and skullet holds the skeleton back 150 ms, so a quick load never
     * shows it.
     */
    loading?: boolean;
    /** What the rows are of, above them (a search's words). */
    caption?: ReactNode;
    /** Loads the next page, called as the end of the list nears. */
    loadMore?: (() => void) | undefined;
    isLoadingMore?: boolean;
    /** The list keys (j/k, x, e, ...), for lists of threads. */
    shortcuts?: ShortcutsSource;
    /** Shown over the list's foot while rows are selected: what to do with them. */
    bulkActions?: (selection: { ids: string[]; clear: () => void }) => ReactNode;
    /** Shown in place of the rows when there are none (or they failed to load). */
    empty?: ReactNode;
    /** Rows that are not threads (drafts) have no context menu. */
    rowMenu?: boolean;
  },
) {
  const threads = props.rows;
  const [selected, setSelected] = useState<Selection>(new Set());
  const count = selected === "all" ? threads.length : selected.size;
  const { threadId } = useParams({ strict: false });
  const location = useLocation();
  const navigate = useNavigate();
  const closeHref = threadId
    ? location.pathname.slice(0, location.pathname.lastIndexOf("/")) + location.searchStr
    : undefined;
  const onDismiss = (id: string) => {
    if (id !== threadId) return;
    const to = nextThreadHref({ rows: threads, href: props.href, closeHref }, id);
    if (to) void navigate({ href: to });
  };
  const listRef = useRef<HTMLElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const readerWidth = useStoredWidth("omni.reader.width", DEFAULT_READER_WIDTH, 420, 960);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    if (!threadId) return;
    const row = listRef.current?.querySelector(`[data-key="${CSS.escape(threadId)}"]`);
    row?.scrollIntoView({ block: "nearest" });
  }, [threadId]);
  const actions = useRef<ThreadListActions | null>(null);
  const view = props.shortcuts?.view;
  const openList = useMemo(
    () => ({ rows: threads, href: props.href, closeHref, view }),
    [threads, props.href, closeHref, view],
  );

  const rows = (
    <RowHover>
      <Rows
        label={props.title}
        rows={threads}
        grouped={props.grouped}
        href={props.href}
        selected={selected}
        onSelectionChange={setSelected}
        loadMore={props.loadMore}
        isLoadingMore={props.isLoadingMore}
      />
    </RowHover>
  );

  return (
    <div className="flex h-[var(--shell-height,100svh)] min-h-0 flex-col">
      {props.shortcuts && (
        <ListShortcuts
          {...props.shortcuts}
          threadId={threadId}
          href={props.href}
          selected={selected}
          setSelected={setSelected}
          listRef={listRef}
          actions={actions}
        />
      )}
      <div
        className={`relative flex min-h-0 flex-1 gap-2 ${resizing ? "cursor-ew-resize select-none" : ""}`}
      >
        <section
          ref={listRef}
          className={`relative flex min-w-0 flex-1 flex-col ${ON_GROUND} ${threadId ? "max-md:invisible" : ""}`}
        >
          <Heading className="sr-only">{props.title}</Heading>
          <div className="relative z-20 shrink-0">
            {props.caption && (
              <p className="flex h-12 shrink-0 items-center truncate ps-5.5 pe-5.5 text-sm text-muted-foreground md:ps-4">
                {props.caption}
              </p>
            )}
            {props.filterBar}
            {props.afterHeader}
          </div>

          {props.loading ? (
            <Skeleton
              loading
              label={`Loading ${props.title}`}
              skeleton={<RowBones />}
              className="min-h-0 flex-1 overflow-hidden"
            >
              {null}
            </Skeleton>
          ) : props.empty && !threads.length ? (
            props.empty
          ) : (
            <ListSweepSlot>
              {props.rowMenu === false ? (
                rows
              ) : (
                <RowMenu
                  rows={threads}
                  href={props.href}
                  actions={actions}
                  inTrash={props.shortcuts?.view === "trash"}
                  onDismiss={onDismiss}
                >
                  {rows}
                </RowMenu>
              )}
            </ListSweepSlot>
          )}
          {count > 0 && !props.bulkActions && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-5">
              <span className="rounded-full border bg-background px-3 py-1 text-sm text-muted-foreground tabular-nums shadow-(--shadow-overlay)">
                {count} selected
              </span>
            </div>
          )}
          {count > 0 && props.bulkActions && (
            <div className="pointer-events-none absolute inset-x-0 bottom-4 z-10 flex justify-center px-5">
              <div className="pointer-events-auto max-w-full overflow-x-auto rounded-lg border bg-background p-0.5 ps-3">
                {props.bulkActions({
                  ids: selected === "all" ? threads.map((t) => t.id) : [...selected].map(String),
                  clear: () => setSelected(new Set()),
                })}
              </div>
            </div>
          )}
        </section>
        {threadId && props.children && (
          <div
            ref={readerRef}
            className={READER}
            style={
              readerWidth.isSet
                ? ({ "--reader-w": `min(${readerWidth.width}px, 75%)` } as CSSProperties)
                : undefined
            }
          >
            <ResizeGrip
              side="right"
              label="Resize email panel"
              className="hidden md:block -left-1 w-4 before:left-2"
              width={() => readerRef.current?.getBoundingClientRect().width ?? readerWidth.width}
              onResize={readerWidth.set}
              onReset={readerWidth.reset}
              onResizingChange={setResizing}
            />
            <div
              className={`flex min-h-0 min-w-0 flex-1 overflow-hidden md:rounded-[calc(var(--radius-island)-1px)] ${resizing ? "pointer-events-none" : ""}`}
            >
              <OpenListContext value={openList}>{props.children}</OpenListContext>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const DEFAULT_READER_WIDTH = 551;
const READER =
  "flex bg-card [--background:var(--card)] max-md:absolute max-md:inset-0 max-md:z-20 md:relative md:my-1.5 md:me-1.5 md:w-[var(--reader-w,min(551px,50%))] md:shrink-0 md:rounded-island md:border md:border-island-border";
const ON_GROUND = "[--accent:var(--shell-current)] [--background:var(--shell)]";

const Rows = memo(function Rows(props: {
  label: string;
  rows: ListRow[];
  grouped?: boolean | undefined;
  href: (threadId: string) => string;
  selected: Selection;
  onSelectionChange: (keys: Selection) => void;
  loadMore?: (() => void) | undefined;
  isLoadingMore?: boolean | undefined;
}) {
  const today = useToday();
  const allLabels = useLabels().data;
  const mailboxes = useMailboxes().data ?? [];
  const { user } = useMember();
  const prefetch = usePrefetchThread();
  const topIds = useMemo(() => props.rows.slice(0, 4).map((item) => item.id), [props.rows]);
  useWarmThreads(topIds);
  const mailboxById = useMemo(() => {
    if (mailboxes.length < 2) return undefined;
    const owner = user.name || user.email;
    const map = new Map<string, RowMailboxInfo>();
    for (const box of mailboxes) map.set(box.id, { mailbox: box, name: mailboxName(box, owner) });
    return map;
  }, [mailboxes, user.name, user.email]);
  const groups = useMemo(
    () => (props.grouped ? groupByDate(props.rows, (row) => row.date ?? "") : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `today` moves the groups on.
    [props.grouped, props.rows, today],
  );
  const row = (thread: ListRow) => (
    <ThreadRow
      thread={thread}
      href={props.href(thread.id)}
      allLabels={allLabels}
      mailbox={thread.mailboxId ? mailboxById?.get(thread.mailboxId) : undefined}
      prefetch={prefetch}
    />
  );
  const dependencies = [props.href, today, allLabels, mailboxById, prefetch];
  return (
    <Virtualizer layout={MailListLayout} layoutOptions={LIST_LAYOUT}>
      <GridList
        aria-label={props.label}
        className={`${groups ? "scroll-pt-14" : "scroll-pt-2"} scroll-pb-2 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-transparent *:w-full! *:shrink-0 *:*:w-full!`}
        disallowTypeAhead
        selectionMode="multiple"
        selectionBehavior="toggle"
        selectedKeys={props.selected}
        onSelectionChange={props.onSelectionChange}
      >
        {groups ? (
          <Collection items={groups} dependencies={dependencies}>
            {(group) => (
              <GridListSection
                id={group.id}
                aria-label={group.label}
                className={`h-full divide-y-0 *:w-full ${STUCK} ${group === groups[0] ? "[--solid:32px] *:has-data-[slot=grid-list-header]:top-0!" : "[--solid:36px] *:has-data-[slot=grid-list-header]:-top-1!"}`}
              >
                <DateHeader
                  label={group.label}
                  count={group.rows.length}
                  first={group === groups[0]}
                />
                <Collection items={group.rows} dependencies={dependencies}>
                  {row}
                </Collection>
              </GridListSection>
            )}
          </Collection>
        ) : (
          <Collection items={props.rows} dependencies={dependencies}>
            {row}
          </Collection>
        )}
        <GridListLoadMoreItem
          onLoadMore={props.loadMore}
          isLoading={props.isLoadingMore}
          scrollOffset={3}
        />
      </GridList>
    </Virtualizer>
  );
});

function RowHover({ children }: { children: ReactNode }) {
  const hover = useFluidHoverList({
    itemSelector: "[role='row']",
    highlightedSelector: "[data-focus-visible]",
  });
  return (
    <div className="@container relative flex min-h-0 flex-1 flex-col" {...hover.containerProps}>
      <FluidHoverHighlight {...hover.highlightProps} />
      {children}
    </div>
  );
}

const STUCK =
  "*:has-data-[slot=grid-list-header]:block! *:has-data-[slot=grid-list-header]:bg-[linear-gradient(var(--background)_var(--solid),transparent_var(--solid))]";

const LIST_LAYOUT = { rowSize: 40, gap: 0, loaderSize: 0 };

interface ShortcutsSource {
  view: ThreadView;
  threads: ThreadSummary[];
  loadMore?: (() => void) | undefined;
}

function ListShortcuts({
  actions,
  ...props
}: Parameters<typeof useThreadListShortcuts>[0] & {
  actions: RefObject<ThreadListActions | null>;
}) {
  const current = useThreadListShortcuts(props);
  useEffect(() => {
    actions.current = current;
    return () => {
      actions.current = null;
    };
  });
  return null;
}
