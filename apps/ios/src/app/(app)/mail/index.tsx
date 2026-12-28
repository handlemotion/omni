import { memo, useCallback, useEffect, useMemo, useState } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DraftList } from "@/components/inbox/draft-list.tsx";
import { SearchResults } from "@/components/inbox/search-results.tsx";
import { SearchStart } from "@/components/inbox/search-start.tsx";
import { ThreadList } from "@/components/inbox/thread-list.tsx";
import { COMPOSE_BUTTON_SPACE } from "@/components/shell/compose-button.tsx";
import { FLOATING_BAR_SPACE } from "@/components/shell/floating-bar.tsx";
import { useMenu } from "@/components/shell/menu-context.tsx";
import { TopInset, useMenuPlace, useShellTop } from "@/components/shell/menu-nav.ts";
import { RootPage } from "@/components/shell/root-page.tsx";
import { useRootViews, type RootView } from "@/components/shell/root-views.ts";
import { TabPager } from "@/components/shell/tab-pager.tsx";
import { usePager } from "@/components/shell/use-pager.ts";
import { ViewLine } from "@/components/shell/view-line.tsx";
import { ScrollEdge } from "@/components/ui/scroll-edge.tsx";
import { useMailboxes } from "@/lib/mail.ts";
import { useSession } from "@/lib/session.ts";
import { useDebounced } from "@/lib/use-debounced.ts";
import { space } from "@/theme/tokens.ts";

/** The app's root: every view of the mail side by side under the line that names them, or the search. */
export default function Root() {
  const { mailbox, openMail } = useMenuPlace();
  const { views, index } = useRootViews();
  const { searching } = useMenu();
  const pager = usePager(index);
  const [scrolled, setScrolled] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => setScrolled(new Set()), [mailbox, searching]);
  const onScrolled = useCallback(
    (id: string, under: boolean) =>
      setScrolled((now) => {
        if (now.has(id) === under) return now;
        const next = new Set(now);
        if (under) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  const ids = useMemo(() => views.map((view) => view.id), [views]);
  const show = useCallback(
    (at: number) => {
      const view = views[at];
      if (view) openMail({ page: view.page, label: view.label });
    },
    [views, openMail],
  );
  const renderPane = useCallback(
    (at: number) => {
      const view = views[at];
      return view ? <Pane view={view} onScrolled={onScrolled} /> : null;
    },
    [views, onScrolled],
  );
  return (
    <RootPage
      views={<ViewLine views={views} index={index} pager={pager} onPick={show} />}
      scrolled={scrolled.has(views[index]?.id ?? "")}
    >
      {searching ? (
        <Search />
      ) : (
        <TabPager ids={ids} index={index} pager={pager} onIndex={show} renderPane={renderPane} />
      )}
    </RootPage>
  );
}

const Pane = memo(function Pane(props: {
  view: RootView;
  onScrolled: (id: string, under: boolean) => void;
}) {
  const { id, page, label } = props.view;
  const { onScrolled } = props;
  const top = useShellTop();
  const place = useMenuPlace();
  const user = useSession().data?.user;
  const mailboxes = useMailboxes().data ?? [];
  const mailboxId = mailboxes.find((m) => m.id === place.mailbox)?.id;
  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, contentInset } = event.nativeEvent;
      onScrolled(id, contentOffset.y + contentInset.top > 0);
    },
    [id, onScrolled],
  );
  return (
    <TopInset value={top}>
      <ScrollEdge.Provider value={handleScroll}>
        {page === "drafts" ? (
          <DraftList key={mailboxId} mailboxId={mailboxId} footerSpace={COMPOSE_BUTTON_SPACE} />
        ) : (
          <ThreadList
            key={mailboxId}
            page={page}
            label={label}
            mailboxId={mailboxId}
            mailboxes={mailboxes}
            you={user?.name || user?.email || ""}
            footerSpace={COMPOSE_BUTTON_SPACE}
          />
        )}
      </ScrollEdge.Provider>
    </TopInset>
  );
});

function Search() {
  const { query, setQuery } = useMenu();
  const { top } = useSafeAreaInsets();
  const typed = query.trim();
  const q = useDebounced(typed);
  return (
    <TopInset value={top + space(4)}>
      {typed ? (
        <SearchResults q={q} footerSpace={FLOATING_BAR_SPACE} />
      ) : (
        <SearchStart onSearch={setQuery} />
      )}
    </TopInset>
  );
}
