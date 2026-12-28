import { Redirect, Stack } from "expo-router";
import { useEffect } from "react";
import { IconCircleAlert } from "@/components/icons.ts";
import { MenuProvider } from "@/components/shell/menu-context.tsx";
import { Button } from "@/components/ui/button.tsx";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { Screen } from "@/components/ui/screen.tsx";
import { labelsQuery } from "@/lib/labels.ts";
import { countsQuery, mailboxesQuery, threadsQuery } from "@/lib/mail.ts";
import { usePushNotifications } from "@/lib/push.ts";
import { queryClient } from "@/lib/query-client.ts";
import { useRealtime } from "@/lib/realtime.ts";
import { useSession } from "@/lib/session.ts";
import { useSplashDone } from "@/lib/splash.ts";
import { currentWorkspaceId } from "@/lib/workspace-id.ts";
import { useWorkspace } from "@/lib/workspace.ts";
import { colors } from "@/theme/tokens.ts";

/**
 * Everything past sign-in: Mail's stack, whose root page holds the tabs (`RootPage`).
 * Signed out, or signed out elsewhere, goes back to sign-in. Calls wait for the workspace list
 * unless a stored workspace is already known, in which case the inbox warms alongside it; if
 * that workspace turns out to be gone, `openWorkspace` drops the warmed cache.
 */
export default function SignedInLayout() {
  const session = useSession();
  const { active, ready, workspaces } = useWorkspace();
  const userId = session.data?.user.id;
  const storedWorkspace = currentWorkspaceId();
  useEffect(() => {
    if (!userId || !storedWorkspace) return;
    void queryClient.prefetchQuery(mailboxesQuery());
    void queryClient.prefetchQuery(countsQuery());
    void queryClient.prefetchQuery(labelsQuery());
    void queryClient.prefetchInfiniteQuery(threadsQuery("inbox", undefined));
  }, [userId, storedWorkspace]);
  const signedIn = session.data && ready ? active?.id : undefined;
  useRealtime(signedIn, userId);
  usePushNotifications(signedIn, userId);
  useSplashDone(ready || workspaces.isError);
  if (session.isPending && !session.data) return null;
  if (!session.data) return <Redirect href="/sign-in" />;
  if (!active || !ready) {
    if (!workspaces.isError) return null;
    return (
      <Screen>
        <EmptyState icon={IconCircleAlert} title="Wok didn't load">
          <Button intent="plain" label="Try again" onPress={() => void workspaces.refetch()} />
        </EmptyState>
      </Screen>
    );
  }
  return (
    <MenuProvider>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </MenuProvider>
  );
}
