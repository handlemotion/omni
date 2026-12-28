import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { IconX } from "@/components/icons.ts";
import { headerControl, space } from "@/theme/tokens.ts";
import { HeaderButton } from "./header-button.tsx";
import { Text } from "./text.tsx";

/** A drawer's top row, under its grabber: Close, the title in the middle, and `action`. */
export function SheetHeader(props: { title: string; onClose: () => void; action?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.close}>
        <HeaderButton icon={IconX} label="Close" onPress={props.onClose} />
      </View>
      <Text
        size="md"
        weight="medium"
        numberOfLines={1}
        accessibilityRole="header"
        style={styles.title}
      >
        {props.title}
      </Text>
      {props.action ?? <View style={styles.spacer} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    paddingHorizontal: space(3.5),
    paddingTop: space(5),
    paddingBottom: space(3),
  },
  close: { left: -space(2.5) },
  title: { flex: 1, minWidth: 0, textAlign: "center" },
  spacer: { width: headerControl },
});
