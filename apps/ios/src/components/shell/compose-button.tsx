import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { StyleSheet } from "react-native";
import { IconPlus } from "@/components/icons.ts";
import { PressableScale } from "@/components/ui/pressable-scale.tsx";
import { colors, composeControl, radius, space } from "@/theme/tokens.ts";
import { useMenu } from "./menu-context.tsx";
import { useMenuPlace } from "./menu-nav.ts";

/** How far the mail page scrolls past its last row, so New message never covers it. */
export const COMPOSE_BUTTON_SPACE = composeControl + space(8);

/** New message, floating over the bottom right of the mail page; an open search takes its place. */
export function ComposeButton() {
  const { searching } = useMenu();
  const { mailbox } = useMenuPlace();
  if (searching) return null;
  return (
    <PressableScale
      accessibilityLabel="New message"
      onPress={() => {
        void Haptics.selectionAsync();
        router.push({ pathname: "/mail/compose", params: mailbox ? { mailbox } : {} });
      }}
      containerStyle={styles.place}
      style={styles.button}
    >
      <IconPlus size={GLYPH} color={colors.primaryForeground} />
    </PressableScale>
  );
}

const GLYPH = space(6);
const INSET = space(7);

const styles = StyleSheet.create({
  place: { position: "absolute", right: INSET, bottom: INSET },
  button: {
    width: composeControl,
    height: composeControl,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.compose,
    borderCurve: "continuous",
    backgroundColor: colors.primaryButton,
  },
});
