import { useLocation, useRouter } from "@tanstack/react-router";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addTab,
  closeTab,
  follow,
  homeHref,
  isPinnedHref,
  loadTabs,
  saveTabs,
  type ShellTab,
  type ShellTabs,
} from "@/lib/shell-tabs.ts";
import { useWorkspaceSlug } from "./use-workspaces.ts";

interface TabsApi {
  tabs: ShellTab[];
  selected: string;
  select: (id: string, navigate?: boolean) => void;
  add: (href: string) => void;
  close: (id: string) => void;
}

const TabsContext = createContext<TabsApi | null>(null);

/**
 * The workspace's tabs, kept per browser. `select` brings a tab forward and opens its page (a
 * press on the tab's own link navigates by itself: `navigate` false); `add` opens a page in a
 * new tab after the others. Under the pinned tab (Notifications) every tab is behind it, so
 * closing one leaves Notifications in front. The URL is the tab in front: every page the shell
 * opens (a link, Back, a redirect) becomes that tab's page once the router settles there, and
 * bringing a tab forward opens its page. Mount once around the shell.
 */
export function ShellTabsProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspaceSlug();
  const router = useRouter();
  const href = useLocation({ select: (location) => location.href });
  const [state, setState] = useState(() => loadTabs(workspace, href));
  const [loadedFor, setLoadedFor] = useState(workspace);
  if (loadedFor !== workspace) {
    setLoadedFor(workspace);
    setState(loadTabs(workspace, href));
  }
  useEffect(
    () =>
      router.subscribe("onResolved", () =>
        setState((now) => follow(now, router.state.location.href)),
      ),
    [router],
  );
  useEffect(() => saveTabs(workspace, state), [workspace, state]);

  const api = useMemo<TabsApi>(() => {
    const open = (next: ShellTabs) => {
      setState(next);
      const tab = next.tabs.find((t) => t.id === next.selected);
      if (tab && tab.href !== router.state.location.href) void router.navigate({ href: tab.href });
    };
    return {
      tabs: state.tabs,
      selected: state.selected,
      select: (id, navigate = true) => {
        const pinned = isPinnedHref(router.state.location.href);
        if (id === state.selected && !pinned) return;
        const next = { ...state, selected: id };
        if (navigate) open(next);
        else setState(next);
      },
      add: (to) => open(addTab(state, to)),
      close: (id) => {
        const next = closeTab(state, id, homeHref(workspace));
        if (isPinnedHref(router.state.location.href)) setState(next);
        else open(next);
      },
    };
  }, [state, router, workspace]);

  return <TabsContext value={api}>{children}</TabsContext>;
}

export function useShellTabs() {
  const tabs = use(TabsContext);
  if (!tabs) throw new Error("useShellTabs outside ShellTabsProvider");
  return tabs;
}
