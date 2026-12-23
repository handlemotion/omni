import type { ThreadSummary } from "@omni/client";
import { SearchButton } from "@/components/search/search-trigger";
import { useLocation, useParams } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Selection } from "react-aria-components";
import { Collection } from "react-aria-components/Collection";
import { GridListLoadMoreItem } from "react-aria-components/GridList";
import { ListLayout, Virtualizer } from "react-aria-components/Virtualizer";
import { Skeleton } from "skullet/react";
import { DateHeader, RowBones, ThreadRow } from "@/components/inbox/thread-row";
import { ListSweepSlot } from "@/components/inbox/list-sweep";
import { OpenListContext } from "@/components/inbox/open-list";
import { MarkAllReadAction, ReloadAction } from "@/components/inbox/list-header-actions";
import { ThreadFilterButton, ThreadFilterChips } from "@/components/inbox/thread-filter";
import { RowMenu } from "@/components/inbox/row-menu";
import { EmptyState } from "@/components/empty/empty-state";
import { ThreadListEmpty } from "@/components/inbox/list-empty";
import { Button, PageBarActions } from "@/components/ui/button";
import { PagePresence } from "@/components/talk/presence-stack";
import { FluidHoverHighlight } from "@/components/ui/fluid-hover-highlight";
import { GridList, GridListSection } from "@/components/ui/grid-list";
import { Heading } from "@/components/ui/heading";
import { PageNav } from "@/components/shell/page-nav";
import { useFluidHoverList } from "@/hooks/use-fluid-hover-list";
import { ResizeGrip, useStoredWidth } from "@/components/ui/resize-grip";
import { ShellPane } from "@/components/shell/shell-panel";
import { useFullScreen } from "@/hooks/use-full-screen.ts";
import { useThreads } from "@/hooks/use-mail.ts";
import { useToday } from "@/hooks/use-today.ts";
import {
  useThreadListShortcuts,
  type ThreadListActions,
} from "@/hooks/use-thread-list-shortcuts.ts";
import { groupByDate } from "@/lib/date-groups.ts";
import { senderAddress, senderLabel } from "@/lib/threads.ts";
import type { ThreadFilter, ThreadView } from "@/lib/types.ts";

const READER_WIDTH = 550;
const READER_WIDE = 800;
const READER_SHARE = 0.58;
const NAV_WIDTH = 312;
const READER_MIN = 400;
const READER_MAX = 4096;
const LIST_MIN = 320;

const readerWidth = () =>
  Math.round(
    Math.min(READER_WIDE, Math.max(READER_WIDTH, (window.innerWidth - NAV_WIDTH) * READER_SHARE)),
  );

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
  /** The open thread, beside the list. */
  children?: ReactNode;
  afterHeader?: ReactNode;
  /** After the reload button in the header: the list's own controls (the thread list's Filter). */
  headerActions?: ReactNode;
  /** Under the header: what the list is narrowed by, as removable chips. */
  filterBar?: ReactNode;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  /** Rows under relative date headers (Today, Yesterday, ...), from each row's `date`. */
  grouped?: boolean;
}

/** One view's threads (inbox, a label, all mail...), loading more as it scrolls. */
export function ThreadList(props: ListProps & { filter: ThreadFilter }) {
  const {
    threads,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isPending,
    isError,
    isSuccess,
    refetch,
  } = useThreads(props.filter);
  const { lane, label } = props.filter;
  const rows = useMemo(
    () => threads.map((thread) => ({ ...toRow(thread), listLabel: label ?? lane })),
    [threads, lane, label],
  );
  const loadMore = useMemo(
    () => (hasNextPage ? () => void fetchNextPage() : undefined),
    [hasNextPage, fetchNextPage],
  );
  return (
    <List
      grouped
      {...props}
      headerActions={
        <>
          <MarkAllReadAction filter={props.filter} threads={threads} hasMore={!!hasNextPage} />
          <ThreadFilterButton filter={props.filter} />
        </>
      }
      filterBar={<ThreadFilterChips filter={props.filter} />}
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

const toRow = (thread: ThreadSummary) => {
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
  };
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
    /** What the header says about the rows' order or scope, after the title. */
    caption?: ReactNode;
    /** Loads the next page, called as the end of the list nears. */
    loadMore?: (() => void) | undefined;
    isLoadingMore?: boolean;
    /** The list keys (j/k, x, e, ...), for lists of threads. */
    shortcuts?: ShortcutsSource;
    /** Shown in the header while rows are selected: what to do with them. */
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
  const [fullScreen] = useFullScreen();
  const { threadId } = useParams({ strict: false });
  const location = useLocation();
  const closeHref = threadId
    ? location.pathname.slice(0, location.pathname.lastIndexOf("/")) + location.searchStr
    : undefined;
  const detail = !!threadId;
  const hideList = fullScreen && detail;
  const listRef = useRef<HTMLElement>(null);
  const actions = useRef<ThreadListActions | null>(null);
  const split = detail && !hideList;
  const reader = useStoredWidth("omni:reader-width", readerWidth(), READER_MIN, READER_MAX);
  const rowRef = useRef<HTMLDivElement>(null);
  const resizeList = (listWidth: number) => {
    const both = (listRef.current?.offsetWidth ?? 0) + reader.width;
    reader.set(both - Math.max(LIST_MIN, listWidth));
  };
  const [resizing, setResizing] = useState(false);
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
        current={threadId}
        closeHref={closeHref}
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
          listHidden={hideList}
          actions={actions}
        />
      )}
      <div
        ref={rowRef}
        className={`flex min-h-0 flex-1 ${resizing ? "cursor-ew-resize select-none" : ""}`}
      >
        <section
          ref={listRef}
          className={`relative flex flex-1 flex-col ${split ? "min-w-80" : "min-w-0"} ${hideList ? "hidden" : ""}`}
        >
          <header className="@container/list-head flex h-bar shrink-0 items-center gap-2 ps-5.5 pe-2">
            <PageNav />
            <Heading className="shrink-0 text-md whitespace-nowrap">{props.title}</Heading>
            <span className="min-w-0 flex-1 truncate text-xs text-subtle-foreground">
              {props.caption}
            </span>
            {count > 0 && !props.bulkActions && (
              <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                {count} selected
              </span>
            )}
            <div className="flex min-w-0 items-center gap-1.5 *:shrink-0">
              <PagePresence />
              <PageBarActions>
                <span className="flex md:hidden">
                  <SearchButton />
                  <ReloadAction />
                </span>
                {props.headerActions}
              </PageBarActions>
            </div>
          </header>

          {props.filterBar}
          {props.afterHeader}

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
                >
                  {rows}
                </RowMenu>
              )}
            </ListSweepSlot>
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
          <ShellPane
            shell={split}
            width={split ? reader.width : undefined}
            inPlace={`relative flex min-w-0 ${split ? "shrink" : "flex-1"}`}
            grip={
              split
                ? (className) => (
                    <ResizeGrip
                      className={className}
                      label="Resize list"
                      width={() => listRef.current?.offsetWidth ?? 0}
                      onResize={resizeList}
                      onReset={reader.reset}
                      onResizingChange={setResizing}
                    />
                  )
                : undefined
            }
          >
            <OpenListContext value={openList}>{props.children}</OpenListContext>
          </ShellPane>
        )}
      </div>
    </div>
  );
}

const Rows = memo(function Rows(props: {
  label: string;
  rows: ListRow[];
  grouped?: boolean | undefined;
  href: (threadId: string) => string;
  current: string | undefined;
  closeHref: string | undefined;
  selected: Selection;
  onSelectionChange: (keys: Selection) => void;
  loadMore?: (() => void) | undefined;
  isLoadingMore?: boolean | undefined;
}) {
  const today = useToday();
  const groups = useMemo(
    () => (props.grouped ? groupByDate(props.rows, (row) => row.date ?? "") : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `today` moves the groups on.
    [props.grouped, props.rows, today],
  );
  const row = (thread: ListRow) => (
    <ThreadRow
      thread={thread}
      href={
        thread.id === props.current && props.closeHref ? props.closeHref : props.href(thread.id)
      }
      isCurrent={thread.id === props.current}
    />
  );
  const dependencies = [props.href, props.current, props.closeHref, today];
  return (
    <Virtualizer layout={ListLayout} layoutOptions={LIST_LAYOUT}>
      <GridList
        aria-label={props.label}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none bg-transparent *:w-full *:*:w-full"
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
                className="divide-y-0 *:w-full"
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

const LIST_LAYOUT = { rowSize: 40, gap: 2, estimatedHeadingSize: 48, loaderSize: 0 };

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
