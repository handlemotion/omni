import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { ScrollView, StyleSheet } from "react-native";
import { useTopInset } from "@/components/shell/menu-nav.ts";
import { IconInbox } from "@/components/icons.ts";
import { Button } from "@/components/ui/button.tsx";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { ListSkeleton } from "@/components/ui/list-skeleton.tsx";
import { LoadingPage } from "@/components/ui/loading-page.tsx";
import { useScrollEdge } from "@/components/ui/scroll-edge.tsx";
import { useSearch } from "@/lib/mail.ts";
import { rememberSearch } from "@/lib/recent-searches.ts";
import { space } from "@/theme/tokens.ts";
import { ThreadRow } from "./thread-row.tsx";

/** Threads matching `q` across the workspace's mail, best first; a tap opens one and keeps `q` as a recent search. */
export function SearchResults({ q, footerSpace = 0 }: { q: string; footerSpace?: number }) {
  const search = useSearch(q);
  const onScroll = useScrollEdge();
  const inset = useTopInset();
  if (search.isPending) {
    return (
      <LoadingPage>
        <ListSkeleton round />
      </LoadingPage>
    );
  }
  if (!search.data?.length) {
    return (
      <ScrollView
        contentInsetAdjustmentBehavior={inset > 0 ? "never" : "automatic"}
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.fill}
      >
        {search.isError ? (
          <EmptyState icon={IconInbox} title="Search didn't load">
            <Button intent="plain" label="Try again" onPress={() => void search.refetch()} />
          </EmptyState>
        ) : (
          <EmptyState icon={IconInbox} title="No results" />
        )}
      </ScrollView>
    );
  }
  return (
    <FlashList
      contentInsetAdjustmentBehavior={inset > 0 ? "never" : "automatic"}
      onScroll={onScroll}
      scrollEventThrottle={16}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      data={search.data}
      keyExtractor={(hit) => hit.threadId}
      contentContainerStyle={{
        ...styles.list,
        paddingTop: space(1) + inset,
        paddingBottom: space(8) + footerSpace,
      }}
      renderItem={({ item }) => (
        <ThreadRow
          thread={{
            sender: item.from.name || item.from.address,
            senderAddress: item.from.address,
            subject: item.subject,
            snippet: item.snippet,
            unread: item.unread,
            lastMessageAt: item.lastMessageAt,
            messageCount: item.messageCount,
          }}
          onPress={() => {
            rememberSearch(q);
            router.push({ pathname: "/mail/thread/[id]", params: { id: item.threadId, q } });
          }}
        />
      )}
    />
  );
}

const styles = StyleSheet.create({
  fill: { flexGrow: 1 },
  list: { paddingTop: space(1), paddingBottom: space(8) },
});
