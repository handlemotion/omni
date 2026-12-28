import { createFileRoute, notFound, Outlet, redirect, useRouter } from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";
import { ComposePane } from "../../components/compose/compose-pane.tsx";
import { ModuleBoundary } from "../../components/errors/error-boundary.tsx";
import { ListSweepProvider } from "../../components/inbox/list-sweep.tsx";
import { CommandMenu } from "../../components/search/command-menu.tsx";
import { KeyboardShortcuts } from "../../components/shell/keyboard-shortcuts.tsx";
import { OfflineNotice } from "../../components/shell/offline-notice.tsx";
import { Sidebar } from "../../components/shell/sidebar.tsx";
import { useWindowControls } from "../../components/shell/window-controls.tsx";

const TopBar = lazy(() =>
  import("../../components/shell/top-bar.tsx").then((m) => ({ default: m.TopBar })),
);
import { useDesktopNotifications } from "../../hooks/use-desktop-notifications.ts";
import { useDesktopShortcuts } from "../../hooks/use-desktop-shortcuts.ts";
import { useDockBadge } from "../../hooks/use-dock-badge.ts";
import { useIsMobile } from "../../hooks/use-mobile.ts";
import { usePreloadScreens } from "../../hooks/use-preload-screens.ts";
import { useRealtimeConnection } from "../../hooks/use-realtime.ts";
import { isSettingsPath, rememberAppHref, useToggleSettings } from "../../hooks/use-settings.ts";
import { useShortcut } from "../../hooks/use-shortcuts.ts";
import { useThreadInItsWorkspace, useWarmWorkspaces } from "../../hooks/use-workspaces.ts";
import { billingQuery } from "../../lib/billing.ts";
import { resolveTheme, savedTheme, setTheme } from "../../lib/color-scheme.ts";
import { currentWorkspaceId } from "../../lib/current-workspace.ts";
import { requireMember, requireUser } from "../../lib/guards.ts";
import {
  allMailboxesQuery,
  countsQuery,
  labelsQuery,
  mailboxesQuery,
} from "../../lib/mail-queries.ts";
import {
  enterWorkspace,
  homeWorkspace,
  inOtherWorkspace,
  legacyPath,
  workspaceBySlug,
  workspaceHome,
  workspaceOfMailbox,
  workspacesQuery,
  workspacesWith,
} from "../../lib/workspaces.ts";

/**
 * The app shell, inside the workspace the URL names by slug: every route below needs
 * the user's member there. Entering it makes it this tab's workspace (every API call names it)
 * and drops anything cached for another. A slug the user has no workspace for is a path from
 * before workspaces were in the URL (`/inbox`), sent on under the session's workspace, or else
 * that workspace's Inbox. The shell loads what the sidebar needs (mailboxes, counts, workspaces)
 * and keeps the workspace's realtime socket open.
 */
export const Route = createFileRoute("/_authed/$workspace")({
  beforeLoad: async ({ context, location, params, preload }) => {
    const client = context.queryClient;
    await requireUser(client, location);
    const workspaces = await workspacesWith(client, (d) => !!workspaceBySlug(d, params.workspace));
    const workspace = workspaceBySlug(workspaces, params.workspace);
    if (!workspace) {
      const home = homeWorkspace(workspaces);
      if (!home) await requireMember(client, location);
      const moved = home && legacyPath(home.slug, location.pathname);
      const href = moved ? `${moved}${location.searchStr}` : home && workspaceHome(home.slug);
      throw redirect({ href: href ?? "/", replace: true });
    }
    const { mailbox } = location.search as { mailbox?: string };
    const owner = mailbox && workspaceOfMailbox(workspaces, mailbox);
    if (owner && owner.id !== workspace.id) {
      throw redirect({
        href: inOtherWorkspace(location.href, owner.slug),
        replace: true,
      });
    }
    if (preload && workspace.id !== currentWorkspaceId()) throw notFound();
    const switched = await enterWorkspace(client, workspace);
    const { member } = await requireMember(client, location);
    return { member, workspace, switched };
  },
  loader: ({ context }) => {
    const client = context.queryClient;
    void client.prefetchQuery(billingQuery());
    void client.prefetchQuery(countsQuery());
    void client.prefetchQuery(labelsQuery());
    const shell = Promise.all([
      client.ensureQueryData(mailboxesQuery()),
      client.ensureQueryData(allMailboxesQuery()),
      client.ensureQueryData(workspacesQuery()),
    ]);
    if (context.switched) {
      shell.catch(() => undefined);
      return;
    }
    return shell;
  },
  component: Shell,
});

function Shell() {
  const { member } = Route.useRouteContext();
  const isMobile = useIsMobile();
  const controls = useWindowControls();
  useThreadInItsWorkspace();
  useRealtimeConnection(member.orgId, { memberId: member.id });
  useDesktopNotifications();
  useDockBadge();
  useDesktopShortcuts();
  usePreloadScreens();
  useWarmWorkspaces();
  useRememberApp();
  useShortcut("settings", useToggleSettings());
  useShortcut("theme", () => setTheme(resolveTheme(savedTheme()) === "dark" ? "light" : "dark"));
  return (
    <ListSweepProvider>
      <div className={SHELL}>
        {isMobile ? (
          <Suspense fallback={null}>
            <TopBar />
          </Suspense>
        ) : (
          <Sidebar />
        )}
        <main className={`flex min-h-0 min-w-0 flex-1 flex-col ${controls ? UNDER_CONTROLS : ""}`}>
          <ModuleBoundary>
            <Outlet />
          </ModuleBoundary>
        </main>
        <ComposePane />
        <CommandMenu />
        <KeyboardShortcuts />
        <OfflineNotice />
      </div>
    </ListSweepProvider>
  );
}

const SHELL =
  "flex h-svh overflow-hidden bg-shell [--shell-height:100svh] max-md:flex-col max-md:[--shell-height:calc(100svh-2*var(--spacing-bar))]";

const UNDER_CONTROLS = "md:pt-bar md:[--shell-height:calc(100svh-var(--spacing-bar))]";

function useRememberApp() {
  const router = useRouter();
  useEffect(() => {
    const remember = () => {
      const { pathname, href } = router.state.location;
      if (!isSettingsPath(pathname)) rememberAppHref(href);
    };
    remember();
    return router.subscribe("onResolved", remember);
  }, [router]);
}
