import { Stack } from "expo-router";
import { sheetOptions, stackOptions } from "@/components/shell/stack-options.ts";
import { sheetOf } from "@/lib/sheets.ts";

const SHEET_DETENTS = [0.58, 0.92];

/** Mail's stack: a page's list and a conversation, writing on a full page that
 * slides up, and menus in native drawers. */
export default function MailLayout() {
  return (
    <Stack screenOptions={stackOptions}>
      <Stack.Screen name="index" options={{ headerShown: false, title: "Mail" }} />
      <Stack.Screen name="thread/[id]" options={{ headerShown: false }} />
      <Stack.Screen
        name="compose"
        options={{ headerShown: false, presentation: "fullScreenModal" }}
      />
      <Stack.Screen
        name="sheet"
        options={({ route }) => {
          const { id } = (route.params ?? {}) as { id?: string };
          return sheetOptions(sheetOf(id)?.detents ?? SHEET_DETENTS);
        }}
      />
    </Stack>
  );
}
