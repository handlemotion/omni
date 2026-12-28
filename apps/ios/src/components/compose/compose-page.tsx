import { useState, type ReactNode } from "react";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedKeyboard,
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { IconChevronDown } from "@/components/icons.ts";
import { Button } from "@/components/ui/button.tsx";
import { HeaderButton } from "@/components/ui/header-button.tsx";
import { Text } from "@/components/ui/text.tsx";
import { colors, gutter, headerControl, space } from "@/theme/tokens.ts";

/** The composer's frame: a full page that slides up, Cancel at the top left and `action` across from it. */
export function ComposeFrame(props: {
  title?: string;
  onClose: () => void;
  action?: ReactNode;
  children: ReactNode;
}) {
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.page, { paddingTop: top }]}>
      <View style={styles.header}>
        <View style={styles.side}>
          <Button intent="quiet" label="Cancel" hitSlop={space(2)} onPress={props.onClose} />
        </View>
        <Text weight="medium" numberOfLines={1} accessibilityRole="header" style={styles.title}>
          {props.title}
        </Text>
        <View style={[styles.side, styles.end]}>{props.action}</View>
      </View>
      {props.children}
    </View>
  );
}

/**
 * A message being written: Cancel (which asks whether to keep a draft) and Send at the top, the
 * fields scrolling under them, and `toolbar` as bare icons resting on the keyboard, which the
 * chevron across from them puts away. A reply or forward names its subject in the middle.
 */
export function ComposePage(props: {
  title?: string;
  canSend: boolean;
  isSending: boolean;
  onSend: () => void;
  onClose: () => void;
  toolbar: ReactNode;
  children: ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useAnimatedKeyboard();
  const [typing, setTyping] = useState(false);
  useAnimatedReaction(
    () => keyboard.height.value > 0,
    (up, was) => {
      if (up !== was) scheduleOnRN(setTyping, up);
    },
  );
  const ride = useAnimatedStyle(() => ({
    paddingBottom: Math.max(keyboard.height.value, bottom),
  }));
  return (
    <ComposeFrame
      title={props.title}
      onClose={props.onClose}
      action={
        <Button
          label="Send"
          disabled={!props.canSend}
          isPending={props.isSending}
          onPress={props.onSend}
        />
      }
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.content}
        style={styles.fields}
      >
        {props.children}
      </ScrollView>
      <Animated.View style={ride}>
        <View style={styles.toolbar}>
          <View style={styles.tools}>{props.toolbar}</View>
          {typing ? (
            <HeaderButton icon={IconChevronDown} label="Hide keyboard" onPress={Keyboard.dismiss} />
          ) : null}
        </View>
      </Animated.View>
    </ComposeFrame>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(2),
    height: headerControl + space(2),
    paddingHorizontal: gutter,
  },
  side: { width: space(20), alignItems: "flex-start" },
  end: { alignItems: "flex-end" },
  title: { flex: 1, minWidth: 0, textAlign: "center" },
  fields: { flex: 1 },
  content: { flexGrow: 1 },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    height: headerControl,
    paddingHorizontal: space(2.5),
  },
  tools: { flexDirection: "row", alignItems: "center" },
});
