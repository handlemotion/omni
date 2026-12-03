import { moduleOfHref, type ModuleId } from "./modules.ts";

/** One tab in the shell: a place in the workspace, the page it last showed. */
export interface ShellTab {
  id: string;
  /** The tab's page, path and query (`/acme/mail/inbox?mailbox=…`). */
  href: string;
  /** The page this tab last showed in each module it has been in, where the module strip takes it back. */
  places?: Partial<Record<ModuleId, string>>;
}

export interface ShellTabs {
  tabs: ShellTab[];
  selected: string;
}

const KEY = "omni:tabs:";

export const newTabId = () => Math.random().toString(36).slice(2, 10);

/**
 * Notifications are the pinned tab at the row's far end, not a page a tab shows: in front while
 * the URL is `/<workspace>/notifications`, the other tabs keeping their pages under it.
 */
export const isPinnedHref = (href: string) =>
  new URL(href, "http://tab").pathname.split("/")[2] === "notifications";

/** Where a workspace's last tab goes when it is closed: the Inbox. */
export const homeHref = (workspace: string) => `/${encodeURIComponent(workspace)}/mail/inbox`;

function remember(places: ShellTab["places"], href: string) {
  const module = moduleOfHref(href);
  return module ? { ...places, [module]: href } : places;
}

function single(href: string) {
  const id = newTabId();
  return { tabs: [{ id, href, places: remember({}, href) }], selected: id } satisfies ShellTabs;
}

const isPlaces = (value: unknown): value is ShellTab["places"] =>
  value === undefined ||
  (typeof value === "object" &&
    value !== null &&
    Object.values(value).every((href) => typeof href === "string" && href.startsWith("/")));

function parse(raw: string | null) {
  const saved = JSON.parse(raw ?? "null") as Partial<ShellTabs> | null;
  const tabs = Array.isArray(saved?.tabs)
    ? saved.tabs.filter(
        (tab): tab is ShellTab =>
          typeof tab?.id === "string" &&
          typeof tab.href === "string" &&
          tab.href.startsWith("/") &&
          !isPinnedHref(tab.href) &&
          isPlaces(tab.places),
      )
    : [];
  const first = tabs[0];
  if (!first) return undefined;
  const selected = tabs.find((tab) => tab.id === saved?.selected) ?? first;
  return { tabs, selected: selected.id } satisfies ShellTabs;
}

/**
 * The workspace's tabs as this browser left them, opened at `href`: a tab already showing it
 * comes forward, else the tab that was in front takes it (the URL always wins). None saved: one
 * tab, at `href`, or at the Inbox when `href` is the pinned tab's.
 */
export function loadTabs(workspace: string, href: string) {
  let saved: ShellTabs | undefined;
  try {
    saved = parse(localStorage.getItem(KEY + workspace));
  } catch {
    saved = undefined;
  }
  if (!saved) return single(isPinnedHref(href) ? homeHref(workspace) : href);
  const showing = saved.tabs.find((tab) => tab.href === href);
  return showing ? { ...saved, selected: showing.id } : follow(saved, href);
}

export function saveTabs(workspace: string, state: ShellTabs) {
  try {
    localStorage.setItem(KEY + workspace, JSON.stringify(state));
  } catch {
    return;
  }
}

/**
 * The tab in front now shows `href`, and remembers it as its module's page; the pinned tab's page
 * leaves every tab as it was.
 */
export function follow(state: ShellTabs, href: string) {
  const front = state.tabs.find((tab) => tab.id === state.selected);
  if (!front || front.href === href || isPinnedHref(href)) return state;
  return {
    ...state,
    tabs: state.tabs.map((tab) =>
      tab.id === state.selected ? { ...tab, href, places: remember(tab.places, href) } : tab,
    ),
  } satisfies ShellTabs;
}

/**
 * A new tab after the others, in front, on `href` with `places` (a copy of the tab it was
 * opened from).
 */
export function addTab(state: ShellTabs, href: string, places?: ShellTab["places"]) {
  const id = newTabId();
  const tab = { id, href, places: remember(places ?? {}, href) };
  return { tabs: [...state.tabs, tab], selected: id } satisfies ShellTabs;
}

/** Where the tab in front goes back to in `module`: the page it last showed there, if any. */
export function placeIn(state: ShellTabs, module: ModuleId) {
  return state.tabs.find((tab) => tab.id === state.selected)?.places?.[module];
}

/**
 * Without tab `id`. Closing the tab in front brings its neighbour forward (the next, else the one
 * before); closing the last leaves one at `fallback`.
 */
export function closeTab(state: ShellTabs, id: string, fallback: string) {
  const at = state.tabs.findIndex((tab) => tab.id === id);
  if (at < 0) return state;
  const tabs = state.tabs.filter((tab) => tab.id !== id);
  if (tabs.length === 0) return single(fallback);
  const next = state.selected === id ? tabs[Math.min(at, tabs.length - 1)] : undefined;
  return { tabs, selected: next?.id ?? state.selected } satisfies ShellTabs;
}
