import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MenuGlyph } from "@/components/brand/menu-glyph.tsx";
import { IconSearch } from "@/components/icons.ts";
import { HeaderButton } from "@/components/ui/header-button.tsx";
import { useReduceMotion } from "@/components/ui/use-reduce-motion.ts";
import { colors, headerBar, space } from "@/theme/tokens.ts";
import { useMenu } from "./menu-context.tsx";

const FADE_MS = 200;

/**
 * The root's top: the menu, the line of views centred on the
 * screen, and Search. It is solid white, with a hairline under it once the page has scrolled.
 */
export function TopBar(props: { views: ReactNode; scrolled: boolean; onMenu: () => void }) {
  const { top } = useSafeAreaInsets();
  const { setQuery, setSearching } = useMenu();
  const still = useReduceMotion();
  const shown = useSharedValue(props.scrolled ? 1 : 0);
  useEffect(() => {
    shown.value = withTiming(props.scrolled ? 1 : 0, { duration: still ? 0 : FADE_MS });
  }, [props.scrolled, still, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.value }));
  return (
    <>
      <View style={[styles.ground, { height: top + headerBar }]}>
        <Animated.View style={[styles.rule, fade]} />
      </View>
      <View style={[styles.bar, { top }]} pointerEvents="box-none">
        <HeaderButton icon={MenuGlyph} label="Menu" light onPress={props.onMenu} />
        {props.views}
        <HeaderButton
          icon={IconSearch}
          label="Search mail"
          light
          onPress={() => {
            setQuery("");
            setSearching(true);
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  ground: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    justifyContent: "flex-end",
    backgroundColor: colors.background,
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    height: headerBar,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space(3),
  },
});
