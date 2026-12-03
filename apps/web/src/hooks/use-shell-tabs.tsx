import { useLocation, useRouter } from "@tanstack/react-router";
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  addTab,
  closeTab,
  follow,
  homeHref,
  loadTabs,
  placeIn,
  saveTabs,
  type ShellTab,
  type ShellTabs,
} from "@/lib/shell-tabs.ts";
import type { ModuleId } from "@/lib/modules.ts";
import { useWorkspaceSlug } from "./use-workspaces.ts";

interface TabsApi {
  tabs: ShellTab[];
  selected: string;
  select: (id: string, navigate?: boolean) => void;
  add: (href: string) => void;
  duplicate: () => void;
  close: (id: string) => void;
  placeIn: (module: ModuleId) => string | undefined;
}

const TabsContext = createContext<TabsApi | null>(null);

/**
 * The workspace's tabs, kept per browser. `select` brings a tab forward and opens its page (a
 * press on the tab's own link navigates by itself: `navigate` false); `add` opens a page in a
 * new tab after the others, and `duplicate` the page of the tab in front, for the module strip to
 * move; `placeIn` is the page the tab in front last showed in a module, if it has been there. The URL is the tab in front: every page the shell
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
  useEffect(() => {
    let asked: string | undefined;
    const offAsked = router.subscribe("onBeforeNavigate", (event) => {
      asked ??= event.toLocation.href;
    });
    const offResolved = router.subscribe("onResolved", () => {
      const href = router.state.location.href;
      const from = asked ?? href;
      asked = undefined;
      setState((now) => follow(now, href, from));
    });
    return () => {
      offAsked();
      offResolved();
    };
  }, [router]);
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
        if (id === state.selected) return;
        const next = { ...state, selected: id };
        if (navigate) open(next);
        else setState(next);
      },
      add: (to) => open(addTab(state, to)),
      duplicate: () => {
        const front = state.tabs.find((tab) => tab.id === state.selected);
        if (front) open(addTab(state, front.href, front.places));
      },
      placeIn: (module) => placeIn(state, module),
      close: (id) => open(closeTab(state, id, homeHref(workspace))),
    };
  }, [state, router, workspace]);

  return <TabsContext value={api}>{children}</TabsContext>;
}

export function useShellTabs() {
  const tabs = use(TabsContext);
  if (!tabs) throw new Error("useShellTabs outside ShellTabsProvider");
  return tabs;
}
