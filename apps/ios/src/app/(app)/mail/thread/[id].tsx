import type { Thread, ThreadSummary } from "@omni/client";
import { router, useIsPreview, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { MessageItem } from "@/components/conversation/message-item.tsx";
import { ThreadBottomBar, ThreadTopBar } from "@/components/conversation/thread-bars.tsx";
import { useThreadActions } from "@/components/conversation/use-thread-actions.ts";
import { IconInbox } from "@/components/icons.ts";
import { FLOATING_BAR_SPACE } from "@/components/shell/floating-bar.tsx";
import { Avatar } from "@/components/ui/avatar.tsx";
import { Button } from "@/components/ui/button.tsx";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { Screen } from "@/components/ui/screen.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Text } from "@/components/ui/text.tsx";
import { idempotencyKey } from "@/lib/ids.ts";
import { listTime, useMarkRead, useThread, useThreadSummary } from "@/lib/mail.ts";
import { colors, gutter, space } from "@/theme/tokens.ts";

/**
 * A conversation, read top to bottom under its own bar (back, ⋯) and properties rail, its
 * actions floating at the bottom. Opening it marks it read, as on the web; a long-press peek at
 * it does not. It zooms open from its row.
 */
export default function ThreadScreen() {
  const { id, page } = useLocalSearchParams<{ id: string; page?: string }>();
  const thread = useThread(id);
  const summary = useThreadSummary(id);
  const actions = useThreadActions(page);
  useMarkReadOnOpen(id, thread.data?.read);

  return (
    <Screen edges={[]}>
      <ThreadTopBar thread={thread.data} page={page} actions={actions} />
      {thread.isPending ? (
        <ThreadLoading summary={summary} />
      ) : thread.isError ? (
        <EmptyState icon={IconInbox} title="This conversation didn't load">
          <Button intent="plain" label="Try again" onPress={() => void thread.refetch()} />
        </EmptyState>
      ) : (
        <>
          <Conversation key={thread.data.id} thread={thread.data} />
          <ThreadBottomBar thread={thread.data} page={page} actions={actions} />
        </>
      )}
    </Screen>
  );
}

function ThreadLoading({ summary }: { summary: ThreadSummary | undefined }) {
  if (!summary) {
    return (
      <View style={styles.loading}>
        <Skeleton width="85%" height={28} />
        <Skeleton width="55%" height={28} />
        <Skeleton width="40%" height={16} />
        <Skeleton width="75%" height={72} />
      </View>
    );
  }
  const sender = summary.latestFrom?.name || summary.latestFrom?.address || "";
  return (
    <View style={styles.body}>
      <View style={styles.subject}>
        <Text size="heading" weight="semibold" accessibilityRole="header">
          {summary.subject}
        </Text>
      </View>
      <View style={styles.previewItem}>
        <View style={styles.previewHeader}>
          <Avatar
            name={sender}
            logo={summary.latestFrom?.address ? { address: summary.latestFrom.address } : null}
            size={space(10)}
            shape="square"
          />
          <View style={styles.previewLines}>
            <View style={styles.previewTop}>
              <Text size="body" weight="semibold" numberOfLines={1} style={styles.previewName}>
                {sender}
              </Text>
              <Text size="caption" tone="mutedForeground" tabular style={styles.previewKeep}>
                {listTime(summary.lastMessageAt)}
              </Text>
            </View>
            <Skeleton width="45%" height={14} />
          </View>
        </View>
        <View style={styles.previewBody}>
          <Skeleton width="90%" height={14} />
          <Skeleton width="75%" height={14} />
          <Skeleton width="60%" height={14} />
        </View>
      </View>
    </View>
  );
}

function Conversation({ thread }: { thread: Thread }) {
  const last = thread.messages.at(-1)?.id;
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(last ? [last] : []));
  const toggle = (messageId: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(messageId)) next.add(messageId);
      return next;
    });
  return (
    <ScrollView
      style={styles.body}
      contentContainerStyle={styles.content}
      maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
    >
      <View style={styles.subject}>
        <Text size="heading" weight="semibold" accessibilityRole="header" selectable>
          {thread.messages[0]?.subject ?? ""}
        </Text>
      </View>
      {thread.messages.map((message) => (
        <MessageItem
          key={message.id}
          threadId={thread.id}
          message={message}
          expanded={open.has(message.id)}
          onToggle={() => toggle(message.id)}
          self={thread.mailboxAddress}
          divided={message.id !== last}
          onOpenAttachment={(file) =>
            router.push({
              pathname: "/mail/attachment/[threadId]/[attachmentId]",
              params: {
                threadId: thread.id,
                attachmentId: file.id,
                name: file.filename,
                mimeType: file.mimeType,
              },
            })
          }
        />
      ))}
    </ScrollView>
  );
}

function useMarkReadOnOpen(threadId: string, read: boolean | undefined) {
  const markRead = useMarkRead();
  const peeking = useIsPreview();
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (peeking || read === undefined || sent.current === threadId) return;
    sent.current = threadId;
    if (!read) markRead.mutate({ threadId, key: idempotencyKey() });
  }, [threadId, read, markRead, peeking]);
}

const styles = StyleSheet.create({
  loading: { padding: gutter, gap: space(8) },
  body: { flex: 1 },
  content: { paddingBottom: FLOATING_BAR_SPACE },
  subject: {
    padding: gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  previewItem: { padding: gutter, gap: space(4) },
  previewHeader: { flexDirection: "row", alignItems: "center", gap: space(3) },
  previewLines: { flex: 1, minWidth: 0, gap: space(1.5) },
  previewTop: { flexDirection: "row", alignItems: "baseline", gap: space(2) },
  previewName: { flex: 1, minWidth: 0 },
  previewKeep: { flexShrink: 0 },
  previewBody: { gap: space(3) },
});
