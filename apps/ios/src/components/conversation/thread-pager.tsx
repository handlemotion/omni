import { useInfiniteQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, {
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { isMailPage, threadsQuery, useSearch, useWarmThreads } from "@/lib/mail.ts";

const PAGE_PREFETCH_THRESHOLD = 3;

/**
 * Resolves the ordered thread IDs behind an open conversation (a mail list or a search), keeping
 * the active thread anchored if new mail arrives and paging older threads in as you swipe near
 * the end. Falls back to `[activeId]` when opened without list context.
 */
export function useThreadListIds(params: {
  activeId: string;
  page?: string;
  mailbox?: string;
  label?: string;
  q?: string;
}) {
  const { activeId, page, mailbox, label, q } = params;
  const mailPage = isMailPage(page) ? page : undefined;
  const threads = useInfiniteQuery({
    ...threadsQuery(mailPage ?? "inbox", mailbox, label),
    enabled: mailPage !== undefined,
  });
  const search = useSearch(mailPage ? "" : (q ?? ""));

  const liveIds = useMemo(() => {
    if (mailPage) return threads.data?.map((item) => item.id) ?? [];
    if (q?.trim()) return search.data?.map((item) => item.threadId) ?? [];
    return [];
  }, [mailPage, threads.data, q, search.data]);

  const [stableIds, setStableIds] = useState<string[]>(() =>
    liveIds.includes(activeId) ? liveIds : [activeId],
  );
  const ids = liveIds.includes(activeId)
    ? liveIds
    : stableIds.includes(activeId)
      ? stableIds
      : [activeId];
  if (ids.length !== stableIds.length || ids.some((item, at) => item !== stableIds[at])) {
    setStableIds(ids);
  }

  const index = Math.max(0, ids.indexOf(activeId));

  useEffect(() => {
    if (
      mailPage &&
      index >= ids.length - PAGE_PREFETCH_THRESHOLD &&
      threads.hasNextPage &&
      !threads.isFetchingNextPage
    ) {
      void threads.fetchNextPage();
    }
  }, [mailPage, index, ids.length, threads.hasNextPage, threads.isFetchingNextPage, threads]);

  const warmIds = useMemo(() => {
    const candidates = [ids[index - 1], ids[index + 1], ids[index + 2]];
    return candidates.filter((item): item is string => Boolean(item));
  }, [ids, index]);
  useWarmThreads(warmIds);

  return { ids, index };
}

/**
 * Conversations laid out side by side: a sideways swipe moves to the previous or next email while
 * keeping only the active conversation and its immediate neighbours mounted.
 */
export function ThreadPager(props: {
  ids: string[];
  index: number;
  onIndex: (index: number) => void;
  renderPane: (threadId: string, isActive: boolean) => ReactNode;
}) {
  const { ids, index, onIndex, renderPane } = props;
  const { width, height } = useWindowDimensions();
  const strip = useAnimatedRef<Animated.ScrollView>();
  const shown = useRef(index);
  const near = useSharedValue(index);
  const [start] = useState({ x: index * width, y: 0 });

  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    near.set(index);
    strip.current?.scrollTo({ x: index * width, animated: false });
  }, [index, width, near, strip]);

  const passed = useCallback(
    (next: number) => {
      if (next === shown.current || next < 0 || next >= ids.length) return;
      shown.current = next;
      onIndex(next);
    },
    [ids.length, onIndex],
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      if (width <= 0) return;
      const next = Math.round(event.contentOffset.x / width);
      if (next === near.get()) return;
      near.set(next);
      scheduleOnRN(passed, next);
    },
  });

  return (
    <Animated.ScrollView
      ref={strip}
      horizontal
      pagingEnabled
      directionalLockEnabled
      scrollsToTop={false}
      showsHorizontalScrollIndicator={false}
      contentInsetAdjustmentBehavior="never"
      contentOffset={start}
      scrollEventThrottle={16}
      style={styles.strip}
      onLayout={() => strip.current?.scrollTo({ x: shown.current * width, animated: false })}
      onScroll={onScroll}
    >
      {ids.map((threadId, at) => (
        <View key={threadId} aria-hidden={at !== index} style={{ width, height }}>
          {Math.abs(at - index) <= 1 ? renderPane(threadId, at === index) : null}
        </View>
      ))}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({ strip: { flex: 1 } });
