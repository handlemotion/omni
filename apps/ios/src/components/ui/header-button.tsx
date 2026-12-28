import { StyleSheet } from "react-native";
import type { Glyph } from "@/components/icons.ts";
import { colors, headerControl, iconSize } from "@/theme/tokens.ts";
import { PressableScale } from "./pressable-scale.tsx";

/** A button at the top of a page or a drawer: the bare icon, muted (`light`, a step lighter), in a 44pt target. */
export function HeaderButton(props: {
  icon: Glyph;
  label: string;
  light?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={props.onPress}
      hitSlop={4}
      accessibilityLabel={props.label}
      style={styles.target}
    >
      <props.icon
        size={iconSize.lg}
        color={props.light ? colors.subtleForeground : colors.mutedForeground}
      />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  target: {
    width: headerControl,
    height: headerControl,
    alignItems: "center",
    justifyContent: "center",
  },
});
