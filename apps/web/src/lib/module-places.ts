import { moduleOfHref, type ModuleId } from "./modules.ts";

/** The page this window last showed in each module of a workspace. */
export type ModulePlaces = Partial<Record<ModuleId, string>>;

const KEY = "omni:places:";

const isPlaces = (value: unknown): value is ModulePlaces =>
  typeof value === "object" &&
  value !== null &&
  Object.values(value).every((href) => typeof href === "string" && href.startsWith("/"));

/** The places this window keeps for `workspace` (per browser tab, so two windows keep their own). */
export function loadPlaces(workspace: string) {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(KEY + workspace) ?? "null");
    const places: ModulePlaces = isPlaces(saved) ? saved : {};
    return places;
  } catch {
    const none: ModulePlaces = {};
    return none;
  }
}

export function savePlaces(workspace: string, places: ModulePlaces) {
  try {
    sessionStorage.setItem(KEY + workspace, JSON.stringify(places));
  } catch {
    return;
  }
}

/**
 * The places once the window shows `href`: it becomes its module's place. `asked` is where the
 * navigation set out for: when that was the place kept for another module and it was sent on out
 * of that module (a deleted file, a redirect), that place is forgotten, so the module switcher
 * opens the module's home instead of being sent away again.
 */
export function follow(places: ModulePlaces, href: string, asked = href) {
  const module = moduleOfHref(href);
  let next: ModulePlaces =
    module && places[module] !== href ? { ...places, [module]: href } : places;
  const left = moduleOfHref(asked);
  if (left && left !== module && next[left] === asked) {
    const { [left]: _gone, ...rest } = next;
    next = rest;
  }
  return next;
}
