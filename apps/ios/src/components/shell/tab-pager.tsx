import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { useAnimatedScrollHandler } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { PaneShown } from "@/components/ui/scroll-edge.tsx";
import { useReduceMotion } from "@/components/ui/use-reduce-motion.ts";
import { release, type Pager } from "./use-pager.ts";

/**
 * The root's pages side by side: a swipe goes to the next one, a tap on the line slides to its page. A page is
 * drawn once it is on screen or beside the one that is, and keeps its place after.
 */
export function TabPager(props: {
  /** Each page's id, in order. */
  ids: string[];
  index: number;
  pager: Pager;
  onIndex: (index: number) => void;
  renderPane: (index: number) => ReactNode;
}) {
  const { ids, index, onIndex } = props;
  const { strip, progress, near, goingTo, slides } = props.pager;
  const { width, height } = useWindowDimensions();
  const still = useReduceMotion();
  const shown = useRef(index);
  const [start] = useState({ x: index * width, y: 0 });
  const [drawn, setDrawn] = useState<ReadonlySet<string>>(() => {
    const initial = ids[index];
    return initial ? new Set([initial]) : new Set();
  });
  const [warmAdjacent, setWarmAdjacent] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setWarmAdjacent(true), 450);
    return () => clearTimeout(timer);
  }, []);
  const currentId = ids[index];
  const wanted = warmAdjacent
    ? ids.slice(Math.max(0, index - 1), index + 2)
    : currentId
      ? [currentId]
      : [];
  if (wanted.some((id) => !drawn.has(id))) setDrawn(new Set([...drawn, ...wanted]));

  useEffect(() => {
    if (shown.current === index) return;
    shown.current = index;
    if (near.value !== index) goingTo.value = index;
    strip.current?.scrollTo({ x: index * width, animated: slides.value && !still });
    slides.value = false;
  }, [index, width, near, goingTo, slides, strip, still]);

  const passed = (next: number) => {
    if (!strip.current) return;
    if (next === shown.current || next < 0 || next >= ids.length) return;
    shown.current = next;
    onIndex(next);
  };
  const onScroll = useAnimatedScrollHandler({
    onBeginDrag: () => release(near, goingTo),
    onScroll: (event) => {
      progress.value = event.contentOffset.x / width;
      const next = Math.round(progress.value);
      const passing = goingTo.value >= 0 && next !== goingTo.value;
      const known = next === near.value;
      near.value = next;
      if (passing) return;
      goingTo.value = -1;
      if (known) return;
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
      scrollEventThrottle={1}
      style={styles.strip}
      onLayout={() => strip.current?.scrollTo({ x: shown.current * width, animated: false })}
      onScroll={onScroll}
    >
      {ids.map((id, at) => (
        <View key={id} aria-hidden={at !== index} style={{ width, height }}>
          <PaneShown.Provider value={at === index}>
            {drawn.has(id) ? props.renderPane(at) : null}
          </PaneShown.Provider>
        </View>
      ))}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({ strip: { flex: 1 } });
