import type { Thread, ThreadSummary } from "@omni/client";
import { router } from "expo-router";
import { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MessageItem } from "@/components/conversation/message-item.tsx";
import {
  THREAD_BAR_BOTTOM,
  THREAD_BAR_TOP,
  threadTopBarHeight,
} from "@/components/conversation/thread-bars.tsx";
import { IconInbox } from "@/components/icons.ts";
import { FLOATING_BAR_SPACE } from "@/components/shell/floating-bar.tsx";
import { Avatar } from "@/components/ui/avatar.tsx";
import { Button } from "@/components/ui/button.tsx";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { Text } from "@/components/ui/text.tsx";
import { useReduceMotion } from "@/components/ui/use-reduce-motion.ts";
import { listTime, useThread, useThreadSummary } from "@/lib/mail.ts";
import { colors, gutter, headerControl, space } from "@/theme/tokens.ts";

const DEFAULT_SUBJECT_HEIGHT = 68;
const MIN_COLLAPSE_DISTANCE = 48;
const MAX_COLLAPSE_WINDOW = 96;

/**
 * One conversation pane inside the email pager (or standalone): its scrolling messages, a big
 * subject that scales down into the top bar between Back and ⋯ as you scroll, and a loading or
 * error fallback that holds the same top bar space.
 */
export const ThreadPane = memo(function ThreadPane(props: { threadId: string; isActive: boolean }) {
  const thread = useThread(props.threadId);
  const summary = useThreadSummary(props.threadId);
  const insets = useSafeAreaInsets();
  const topBarHeight = threadTopBarHeight(insets.top);

  if (thread.isPending) {
    return (
      <View style={styles.pane}>
        <ThreadLoading summary={summary} topBarHeight={topBarHeight} />
        <View pointerEvents="none" style={[styles.paneHeader, { height: topBarHeight }]} />
      </View>
    );
  }
  if (thread.isError) {
    return (
      <View style={[styles.pane, { paddingTop: topBarHeight }]}>
        <EmptyState icon={IconInbox} title="This conversation didn't load">
          <Button intent="plain" label="Try again" onPress={() => void thread.refetch()} />
        </EmptyState>
      </View>
    );
  }
  return (
    <Conversation
      key={thread.data.id}
      thread={thread.data}
      isActive={props.isActive}
      topInset={insets.top}
      topBarHeight={topBarHeight}
    />
  );
});

function ThreadLoading(props: { summary: ThreadSummary | undefined; topBarHeight: number }) {
  const { summary, topBarHeight } = props;
  if (!summary) {
    return (
      <View style={[styles.loading, { paddingTop: topBarHeight + gutter }]}>
        <Skeleton width="85%" height={28} />
        <Skeleton width="55%" height={28} />
        <Skeleton width="40%" height={16} />
        <Skeleton width="75%" height={72} />
      </View>
    );
  }
  const sender = summary.latestFrom?.name || summary.latestFrom?.address || "";
  return (
    <View style={[styles.body, { paddingTop: topBarHeight }]}>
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

function Conversation(props: {
  thread: Thread;
  isActive: boolean;
  topInset: number;
  topBarHeight: number;
}) {
  const { thread, isActive, topInset, topBarHeight } = props;
  const last = thread.messages.at(-1)?.id;
  const subject = thread.messages[0]?.subject ?? "";
  const reduced = useReduceMotion();
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(last ? [last] : []));
  const scrollY = useSharedValue(0);
  const subjectHeight = useSharedValue(DEFAULT_SUBJECT_HEIGHT);

  const toggle = (messageId: string) =>
    setOpen((was) => {
      const next = new Set(was);
      if (!next.delete(messageId)) next.add(messageId);
      return next;
    });

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
    },
  });

  const bigTitleStyle = useAnimatedStyle(() => {
    const end = Math.max(MIN_COLLAPSE_DISTANCE, subjectHeight.get());
    const start = Math.max(0, end - MAX_COLLAPSE_WINDOW);
    const p = interpolate(scrollY.get(), [start, end], [0, 1], Extrapolation.CLAMP);
    const opacity = interpolate(p, [0.25, 0.8], [1, 0], Extrapolation.CLAMP);
    if (reduced) return { opacity };
    const scale = interpolate(p, [0, 1], [1, 0.72], Extrapolation.CLAMP);
    return { opacity, transform: [{ scale }] };
  });

  const compactTitleStyle = useAnimatedStyle(() => {
    const end = Math.max(MIN_COLLAPSE_DISTANCE, subjectHeight.get());
    const start = Math.max(0, end - MAX_COLLAPSE_WINDOW);
    const p = interpolate(scrollY.get(), [start, end], [0, 1], Extrapolation.CLAMP);
    const opacity = interpolate(p, [0.42, 0.92], [0, 1], Extrapolation.CLAMP);
    if (reduced) return { opacity };
    const translateY = interpolate(p, [0.35, 1], [14, 0], Extrapolation.CLAMP);
    const scale = interpolate(p, [0.35, 1], [1.08, 1], Extrapolation.CLAMP);
    return { opacity, transform: [{ translateY }, { scale }] };
  });

  const headerRuleStyle = useAnimatedStyle(() => {
    const end = Math.max(MIN_COLLAPSE_DISTANCE, subjectHeight.get());
    const start = Math.max(0, end - MAX_COLLAPSE_WINDOW);
    const p = interpolate(scrollY.get(), [start, end], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(p, [0.85, 1], [0, 1], Extrapolation.CLAMP),
    };
  });

  return (
    <View style={styles.pane}>
      <Animated.ScrollView
        style={styles.body}
        contentContainerStyle={[styles.content, { paddingTop: topBarHeight }]}
        scrollIndicatorInsets={{ top: topBarHeight }}
        scrollsToTop={isActive}
        onScroll={onScroll}
        scrollEventThrottle={16}
        maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
      >
        <View
          style={styles.subject}
          onLayout={(event) => {
            const height = event.nativeEvent.layout.height;
            if (height > 0) subjectHeight.set(height);
          }}
        >
          <Animated.View style={bigTitleStyle}>
            <Text size="heading" weight="semibold" accessibilityRole="header" selectable>
              {subject}
            </Text>
          </Animated.View>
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
      </Animated.ScrollView>
      <View
        pointerEvents="none"
        style={[styles.paneHeader, { height: topBarHeight, paddingTop: topInset + THREAD_BAR_TOP }]}
      >
        <View style={styles.compactSlot}>
          {subject ? (
            <Animated.View style={compactTitleStyle}>
              <Text
                size="md"
                weight="semibold"
                numberOfLines={1}
                ellipsizeMode="tail"
                style={styles.compactTitle}
              >
                {subject}
              </Text>
            </Animated.View>
          ) : null}
        </View>
        <Animated.View style={[styles.headerRule, headerRuleStyle]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pane: { flex: 1, backgroundColor: colors.background },
  loading: { padding: gutter, gap: space(8) },
  body: { flex: 1 },
  content: { paddingBottom: FLOATING_BAR_SPACE },
  subject: {
    padding: gutter,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  paneHeader: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingBottom: THREAD_BAR_BOTTOM,
    backgroundColor: colors.background,
    justifyContent: "center",
  },
  compactSlot: {
    height: headerControl,
    justifyContent: "center",
    paddingHorizontal: space(14.5),
  },
  compactTitle: {
    textAlign: "center",
  },
  headerRule: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
  },
  previewItem: { padding: gutter, gap: space(4) },
  previewHeader: { flexDirection: "row", alignItems: "center", gap: space(3) },
  previewLines: { flex: 1, minWidth: 0, gap: space(1.5) },
  previewTop: { flexDirection: "row", alignItems: "baseline", gap: space(2) },
  previewName: { flex: 1, minWidth: 0 },
  previewKeep: { flexShrink: 0 },
  previewBody: { gap: space(3) },
});
