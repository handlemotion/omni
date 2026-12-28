import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetHeader } from "@/components/ui/sheet-header.tsx";
import { sheetShown, useSheetOf } from "@/lib/sheets.ts";
import { colors, space } from "@/theme/tokens.ts";

const DISMISS_MS = 360;

/** The native drawer a `BottomSheet` opens: its title over its rows, on one white card. */
export default function SheetRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const navigation = useNavigation();
  const { bottom } = useSafeAreaInsets();
  const sheet = useSheetOf(id);
  const missing = !sheet;

  useEffect(() => {
    const leave = sheetShown(id, () => navigation.goBack());
    return () => {
      const gone = leave();
      gone?.onClose();
      if (gone?.onClosed) setTimeout(gone.onClosed, DISMISS_MS);
    };
  }, [id, navigation]);
  useEffect(() => {
    if (missing && navigation.canGoBack()) navigation.goBack();
  }, [missing, navigation]);

  if (!sheet) return null;
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={{ paddingBottom: Math.max(bottom, space(4)) + space(3) }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader title={sheet.title} onClose={sheet.onClose} />
      <View style={styles.rows}>{sheet.children}</View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  rows: { padding: space(1.5) },
});
