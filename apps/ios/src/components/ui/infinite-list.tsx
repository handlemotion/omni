import { FlashList, type FlashListProps } from "@shopify/flash-list";
import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import { useCallback, useMemo, useState, type ComponentType, type ReactElement } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import type { SvgProps } from "react-native-svg";
import { colors, space } from "@/theme/tokens.ts";
import { Button } from "./button.tsx";
import { EmptyState } from "./empty-state.tsx";
import { ListSkeleton } from "./list-skeleton.tsx";
import { LoadingPage } from "./loading-page.tsx";
import { useTopInset } from "@/components/shell/menu-nav.ts";
import { insetBelow, usePaneShown, useScrollEdge } from "./scroll-edge.tsx";

type Glyph = ComponentType<SvgProps & { size?: number }>;

interface Paged<T, R> {
  query: UseInfiniteQueryResult<T[]>;
  /** The rows to draw from the loaded items (headings between them), when not the items as they are. */
  rows?: (items: T[]) => R[];
  keyOf: (row: R) => string;
  renderItem: (row: R, index: number, count: number) => ReactElement;
  /** Tells rows of different shapes apart (a day's heading, a thread), so they recycle apart. */
  typeOf?: (row: R) => string;
  icon: Glyph;
  empty: string;
  /** Drawn instead of `ListSkeleton` while the first page loads. */
  skeleton?: ReactElement;
  /** Room past the last row, for what floats over the list's bottom (the floating bar). */
  footerSpace?: number;
  onViewableItemsChanged?: FlashListProps<R>["onViewableItemsChanged"];
  viewabilityConfig?: FlashListProps<R>["viewabilityConfig"];
}

/**
 * A paged list under a native header, on FlashList (rows recycle, so a long list scrolls at
 * frame rate): skeleton rows while the first page loads, a retry when it fails, `empty` centered
 * on the page when it has nothing, more as you scroll, pull to refresh. The query's `select` must hand back the
 * flat array of rows.
 */
export function InfiniteList<T, R = T>(props: Paged<T, R>) {
  const { query, rows: toRows } = props;
  const { refetch } = query;
  const onScroll = useScrollEdge();
  const inset = useTopInset();
  const shown = usePaneShown();
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  }, [refetch]);
  const contentContainerStyle = useMemo(
    () => ({ paddingTop: space(1), paddingBottom: space(8) + (props.footerSpace ?? 0) }),
    [props.footerSpace],
  );
  const rows = useMemo(
    () => (query.data ? (toRows ? toRows(query.data) : (query.data as unknown as R[])) : []),
    [query.data, toRows],
  );
  if (query.isPending) return <LoadingPage>{props.skeleton ?? <ListSkeleton />}</LoadingPage>;
  const refresh = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={handleRefresh}
      tintColor={colors.mutedForeground}
    />
  );
  if (!rows.length) {
    const failed = query.isError && !query.data;
    return (
      <View style={styles.fill}>
        <EmptyState icon={props.icon} title={failed ? "This list didn't load" : props.empty}>
          {failed ? (
            <Button intent="plain" label="Try again" onPress={() => void query.refetch()} />
          ) : null}
        </EmptyState>
      </View>
    );
  }
  return (
    <FlashList
      contentInsetAdjustmentBehavior={inset > 0 ? "never" : "automatic"}
      {...insetBelow(inset)}
      onScroll={onScroll}
      scrollsToTop={shown}
      scrollEventThrottle={16}
      drawDistance={500}
      data={rows}
      keyExtractor={props.keyOf}
      getItemType={props.typeOf}
      renderItem={({ item, index }) => props.renderItem(item, index, rows.length)}
      contentContainerStyle={contentContainerStyle}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
      }}
      onEndReachedThreshold={1.5}
      onViewableItemsChanged={props.onViewableItemsChanged}
      viewabilityConfig={props.viewabilityConfig}
      refreshControl={refresh}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
