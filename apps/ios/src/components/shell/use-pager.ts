import Animated, {
  scrollTo,
  useAnimatedRef,
  useSharedValue,
  type SharedValue,
} from "react-native-reanimated";

/**
 * What the pages and the line that names them share, so dragging either one moves both: the
 * `strip` of pages, its `progress` in pages, the page last seen `near`est, and the one a pick is
 * `goingTo`, those it passes going unreported (-1 when none is). A change of
 * page `slides` only when the line was tapped; one from the menu is there at once.
 */
export function usePager(index: number) {
  const strip = useAnimatedRef<Animated.ScrollView>();
  const progress = useSharedValue(index);
  const near = useSharedValue(index);
  const goingTo = useSharedValue(-1);
  const slides = useSharedValue(false);
  return { strip, progress, near, goingTo, slides };
}

export type Pager = ReturnType<typeof usePager>;

/** On the UI thread: a finger took over, so the next page near is reported whichever it is. */
export function release(near: SharedValue<number>, goingTo: SharedValue<number>) {
  "worklet";
  near.value = -1;
  goingTo.value = -1;
}

/** On the UI thread: put the strip at `page` (a fraction while a finger drags), its nearest page reported. */
export function movePager(
  pager: Pager,
  page: number,
  options: { width: number; animated: boolean },
) {
  "worklet";
  release(pager.near, pager.goingTo);
  scrollTo(pager.strip, page * options.width, 0, options.animated);
}
