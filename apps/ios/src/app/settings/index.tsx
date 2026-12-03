import { Stack, router } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconChevronLeft } from "@/components/icons.ts";
import { FloatingButton } from "@/components/ui/floating.tsx";
import { IdentitySection } from "@/components/settings/identity-section.tsx";
import { InboxesSection } from "@/components/settings/inboxes-section.tsx";
import { SettingsRow, SettingsSection } from "@/components/settings/settings-list.tsx";
import { signOut, useSession } from "@/lib/session.ts";
import { space } from "@/theme/tokens.ts";

/** Your settings on the phone: who you are, your inboxes' names, and Log out. */
export default function Settings() {
  const insets = useSafeAreaInsets();
  if (!useSession().data) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={[styles.top, { paddingTop: insets.top + space(2) }]}>
        <FloatingButton icon={IconChevronLeft} label="Back" compact onPress={() => router.back()} />
      </View>
      <ScrollView
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
        <IdentitySection />
        <InboxesSection />
        <SettingsSection>
          <SettingsRow
            label="Log out"
            destructive
            onPress={() => {
              router.back();
              void signOut();
            }}
          />
        </SettingsSection>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", paddingHorizontal: space(4), paddingBottom: space(2.5) },
  content: { padding: space(4), paddingBottom: space(12), gap: space(6) },
});
