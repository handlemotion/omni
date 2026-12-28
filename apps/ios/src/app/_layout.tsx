import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack, useNavigationContainerRef, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBarBlur } from "@/components/ui/edge-blur.tsx";
import { warmSessionCookie } from "@/lib/api.ts";
import { queryClient } from "@/lib/query-client.ts";
import { holdSplash } from "@/lib/splash.ts";
import { useClearCacheOnUserChange } from "@/lib/session.ts";
import { useFetchUpdatesOnForeground } from "@/lib/updates.ts";
import {
  initErrorReporting,
  registerNavigation,
  trackScreen,
  withErrorReporting,
} from "@/lib/telemetry.ts";
import { colors } from "@/theme/tokens.ts";

WebBrowser.maybeCompleteAuthSession();
initErrorReporting();
holdSplash();
warmSessionCookie();

export default withErrorReporting(RootLayout);

function RootLayout() {
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold });
  useScreenTracking();
  useClearCacheOnUserChange();
  useFetchUpdatesOnForeground();
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
            }}
          >
            <Stack.Screen name="settings" options={{ presentation: "modal" }} />
          </Stack>
          <StatusBarBlur />
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function useScreenTracking() {
  const navigation = useNavigationContainerRef();
  const pathname = usePathname();
  useEffect(() => {
    registerNavigation(navigation);
  }, [navigation]);
  useEffect(() => trackScreen(pathname), [pathname]);
}

const styles = StyleSheet.create({ root: { flex: 1 } });
