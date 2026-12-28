import { memo, useId, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { PressableScale } from "@/components/ui/pressable-scale.tsx";
import { Text } from "@/components/ui/text.tsx";
import { movePager, type Pager } from "./use-pager.ts";
import { colors, headerControl, space } from "@/theme/tokens.ts";

const RESTING = 0.36;
const EDGE = space(7);
const SLOP = 6;
const THROW = 0.12;

/**
 * The root's views as one line of words, the shown one dark in the centre and its neighbours grey
 * either side, dissolving at the ends. It moves with the pages, and dragging it moves them; a tap goes
 * to a view.
 */
export function ViewLine(props: {
  views: { id: string; title: string; count?: string }[];
  index: number;
  pager: Pager;
  onPick: (index: number) => void;
}) {
  const { views, index, pager, onPick } = props;
  const { progress } = pager;
  const page = useWindowDimensions().width;
  const [width, setWidth] = useState(0);
  const [middles, setMiddles] = useState<Readonly<Record<string, number>>>({});
  const stops = useMemo(() => views.map((view) => middles[view.id] ?? 0), [views, middles]);
  const places = useMemo(() => views.map((_, at) => at), [views]);
  const ready = width > 0 && views.every((view) => middles[view.id] !== undefined);
  const grabbed = useSharedValue(0);
  const drag = usePanGesture({
    enabled: ready,
    activeOffsetX: [-SLOP, SLOP],
    onActivate: () => {
      "worklet";
      grabbed.value = interpolate(progress.value, places, stops);
    },
    onUpdate: (e) => {
      "worklet";
      const at = interpolate(grabbed.value - e.translationX, stops, places, Extrapolation.CLAMP);
      movePager(pager, at, { width: page, animated: false });
    },
    onDeactivate: (e) => {
      "worklet";
      const rest = grabbed.value - e.translationX - e.velocityX * THROW;
      const at = interpolate(rest, stops, places, Extrapolation.CLAMP);
      movePager(pager, Math.round(at), { width: page, animated: true });
    },
  });
  const slide = useAnimatedStyle(() => ({
    opacity: ready ? 1 : 0,
    transform: [
      {
        translateX: width / 2 - interpolate(progress.value, places, stops),
      },
    ],
  }));
  return (
    <GestureDetector gesture={drag}>
      <View
        accessibilityRole="tablist"
        style={styles.window}
        onLayout={(e) => {
          const next = e.nativeEvent.layout.width;
          setWidth((now) => (now === next ? now : next));
        }}
      >
        <Animated.View style={[styles.line, slide]}>
          {views.map((view, at) => (
            <View
              key={view.id}
              onLayout={(e) => {
                const { x, width: wide } = e.nativeEvent.layout;
                const mid = x + wide / 2;
                setMiddles((now) => (now[view.id] === mid ? now : { ...now, [view.id]: mid }));
              }}
            >
              <Word
                title={view.title}
                count={view.count}
                at={at}
                isCurrent={at === index}
                progress={progress}
                onPress={() => {
                  pager.slides.value = at !== index;
                  onPick(at);
                }}
              />
            </View>
          ))}
        </Animated.View>
        <Edge side="left" />
        <Edge side="right" />
      </View>
    </GestureDetector>
  );
}

function Word(props: {
  title: string;
  count?: string;
  at: number;
  isCurrent: boolean;
  progress: SharedValue<number>;
  onPress: () => void;
}) {
  const { at, progress } = props;
  const ink = useAnimatedStyle(() => ({
    opacity: interpolate(Math.min(1, Math.abs(progress.value - at)), [0, 1], [1, RESTING]),
  }));
  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityLabel={[props.title, props.count].filter(Boolean).join(", ")}
      accessibilityState={{ selected: props.isCurrent }}
      aria-selected={props.isCurrent}
      onPress={props.onPress}
      style={styles.word}
    >
      <Animated.View style={[styles.ink, ink]}>
        <Text size="md" weight="medium" numberOfLines={1}>
          {props.title}
        </Text>
        {props.count ? (
          <Text size="caption" weight="medium" tone="mutedForeground" tabular>
            {props.count}
          </Text>
        ) : null}
      </Animated.View>
    </PressableScale>
  );
}

const Edge = memo(function Edge({ side }: { side: "left" | "right" }) {
  const id = useId().replace(/:/g, "");
  const left = side === "left";
  return (
    <View pointerEvents="none" style={[styles.edge, left ? styles.left : styles.right]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1={left ? "0" : "1"} y1="0" x2={left ? "1" : "0"} y2="0">
            <Stop offset={0} stopColor={colors.background} stopOpacity={1} />
            <Stop offset={1} stopColor={colors.background} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  window: { flex: 1, height: headerControl, overflow: "hidden" },
  line: { position: "absolute", left: 0, flexDirection: "row" },
  word: {
    height: headerControl,
    maxWidth: space(48),
    justifyContent: "center",
    paddingHorizontal: space(3),
  },
  ink: { flexDirection: "row", alignItems: "center", gap: space(1) },
  edge: { position: "absolute", top: 0, bottom: 0, width: EDGE },
  left: { left: 0 },
  right: { right: 0 },
});
