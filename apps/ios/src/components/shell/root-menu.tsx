import { BlurView } from "expo-blur";
import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import {
  IconBubble,
  IconBubbleTime,
  IconDrafts,
  IconInbox,
  IconMailUnread,
  IconSend,
  IconPlus,
  IconTrash,
  IconWarning,
  type Glyph,
} from "@/components/icons.ts";
import { PressableScale } from "@/components/ui/pressable-scale.tsx";
import { Text } from "@/components/ui/text.tsx";
import { useReduceMotion } from "@/components/ui/use-reduce-motion.ts";
import { useCreateView, useOwnViews } from "@/lib/labels.ts";
import { useMailPageCounts } from "@/lib/mail-counts.ts";
import { MAIL_PAGES } from "@/lib/mail.ts";
import { colors, iconSize, radius, space } from "@/theme/tokens.ts";
import { useMenuPlace, type RootPageId } from "./menu-nav.ts";
import { viewGlyph } from "./view-glyph.ts";
import { WorkspaceButton } from "./menu-workspace.tsx";

const Blur = Animated.createAnimatedComponent(BlurView);
const ENTER = { duration: 520, dampingRatio: 0.78 } as const;
const LEAVE = { duration: 300, dampingRatio: 1 } as const;
const CLEAR = { duration: 520, easing: Easing.bezier(0.4, 0, 0.2, 1) } as const;
const BLUR = 70;
const TRAVEL = 0.7;
const THROW = 0.12;
const STAYS_PAST = 0.65;

const INSET = space(4);
const PAD = space(4);

const PAGES: { id: RootPageId; icon: Glyph }[] = [
  { id: "inbox", icon: IconInbox },
  { id: "unread", icon: IconMailUnread },
  { id: "needsReply", icon: IconBubble },
  { id: "awaitingReply", icon: IconBubbleTime },
  { id: "drafts", icon: IconDrafts },
  { id: "sent", icon: IconSend },
  { id: "spam", icon: IconWarning },
  { id: "trash", icon: IconTrash },
];

/**
 * The mail's pages and the member's views, as large links springing in from the left over the blurred page, with
 * the workspace at the foot. Picking a link, a tap off them or a swipe left closes it;
 * a picked page is in place behind the blur before it leaves.
 */
export function RootMenu(props: { isOpen: boolean; onClose: () => void }) {
  const { isOpen, onClose } = props;
  const still = useReduceMotion();
  const travel = useWindowDimensions().width * TRAVEL;
  const [drawn, setDrawn] = useState(isOpen);
  if (isOpen && !drawn) setDrawn(true);
  const shown = useSharedValue(0);
  const haze = useSharedValue(0);
  useEffect(() => {
    const gone = (finished?: boolean) => {
      "worklet";
      if (finished && !isOpen) scheduleOnRN(setDrawn, false);
    };
    const to = isOpen ? 1 : 0;
    if (still) {
      shown.value = to;
      haze.value = withTiming(to, { duration: 0 }, gone);
    } else {
      shown.value = withSpring(to, isOpen ? ENTER : LEAVE);
      haze.value = isOpen ? withSpring(1, LEAVE, gone) : withTiming(0, CLEAR, gone);
    }
  }, [isOpen, still, shown, haze]);
  const drag = usePanGesture({
    enabled: isOpen,
    activeOffsetX: -12,
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      "worklet";
      shown.value = Math.max(0, Math.min(1, 1 + e.translationX / travel));
      haze.value = shown.value;
    },
    onDeactivate: (e) => {
      "worklet";
      if (shown.value + (e.velocityX * THROW) / travel < STAYS_PAST) scheduleOnRN(onClose);
      else {
        shown.value = withSpring(1, { ...ENTER, velocity: e.velocityX / travel });
        haze.value = withSpring(1, LEAVE);
      }
    },
  });
  const blur = useAnimatedProps(() => ({ intensity: haze.value * BLUR }));
  const wash = useAnimatedStyle(() => ({ opacity: haze.value }));
  const links = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: interpolate(shown.value, [0, 1], [-travel, 0]) }],
  }));
  if (!drawn) return null;
  return (
    <GestureDetector gesture={drag}>
      <View
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        pointerEvents={isOpen ? "auto" : "none"}
        style={StyleSheet.absoluteFill}
      >
        <Blur tint="light" animatedProps={blur} style={StyleSheet.absoluteFill} />
        <Animated.View style={[StyleSheet.absoluteFill, styles.wash, wash]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View pointerEvents="box-none" style={[styles.fill, links]}>
          <Links onClose={onClose} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function Links({ onClose }: { onClose: () => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const place = useMenuPlace();
  const counts = useMailPageCounts(place.mailbox);
  const own = useOwnViews().data ?? [];
  const newView = useNewView();
  const at = `${place.mailPage}/${place.label ?? ""}`;
  const last = useRef(at);
  useEffect(() => {
    if (last.current === at) return;
    last.current = at;
    onClose();
  }, [at, onClose]);
  const go = (page: RootPageId, label?: string) => {
    if (page === place.mailPage && label === place.label) onClose();
    else place.openMail({ page, label });
  };
  return (
    <>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.rows, { paddingTop: top + space(6) }]}
      >
        <Pressable accessible={false} onPress={onClose} style={StyleSheet.absoluteFill} />
        {PAGES.map(({ id, icon }) => (
          <Row
            key={id}
            icon={icon}
            label={titleOf(id)}
            count={counts[id]}
            isCurrent={!place.label && place.mailPage === id}
            onPress={() => go(id)}
          />
        ))}
        <Text
          size="body"
          weight="medium"
          tone="subtleForeground"
          accessibilityRole="header"
          style={styles.heading}
        >
          Views
        </Text>
        {own.map((view) => (
          <Row
            key={view.id}
            icon={viewGlyph("icon" in view ? view.icon : undefined)}
            label={view.name}
            isCurrent={place.label === view.id}
            onPress={() => go("inbox", view.id)}
          />
        ))}
        <Row icon={IconPlus} label="New view" isCurrent={false} onPress={newView} />
      </ScrollView>
      <View
        pointerEvents="box-none"
        style={[styles.foot, { paddingBottom: Math.max(bottom, space(4)) }]}
      >
        <WorkspaceButton onLeave={onClose} />
      </View>
    </>
  );
}

const titleOf = (id: RootPageId) => (id === "drafts" ? "Drafts" : MAIL_PAGES[id].label);

function useNewView() {
  const create = useCreateView();
  const add = (typed?: string) => {
    const name = typed?.trim();
    if (name) create.mutate(name, { onError: () => Alert.alert("Couldn't create the view") });
  };
  return () =>
    Alert.prompt("New view", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Create", onPress: add },
    ]);
}

function Row(props: {
  icon: Glyph;
  label: string;
  count?: string;
  isCurrent: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      accessibilityLabel={[props.label, props.count].filter(Boolean).join(", ")}
      accessibilityState={{ selected: props.isCurrent }}
      onPress={props.onPress}
      containerStyle={styles.press}
      style={[styles.row, props.isCurrent && styles.current]}
    >
      <props.icon
        size={iconSize.lg}
        color={props.isCurrent ? colors.foreground : colors.subtleForeground}
      />
      <Text
        size="heading"
        weight="medium"
        tone={props.isCurrent ? "foreground" : "mutedForeground"}
        numberOfLines={1}
        style={styles.label}
      >
        {props.label}
      </Text>
      {props.count ? (
        <Text size="body" tone="subtleForeground" tabular>
          {props.count}
        </Text>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  wash: { backgroundColor: colors.menuWash },
  rows: { flexGrow: 1, paddingHorizontal: INSET, paddingBottom: space(6) },
  press: { alignSelf: "flex-start", maxWidth: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(4),
    height: space(12.5),
    paddingHorizontal: PAD,
    borderRadius: radius.compose,
  },
  current: { backgroundColor: colors.menuCurrent },
  label: { flexShrink: 1 },
  heading: { paddingHorizontal: PAD, paddingTop: space(6), paddingBottom: space(2) },
  foot: { paddingHorizontal: INSET + PAD, paddingTop: space(2) },
});
