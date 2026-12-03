/**
 * The workspace's modules, in the order the shell shows them: each one's name, where its paths
 * start in a workspace (`root`) and where it opens (`home`).
 */
export const MODULES = [
  { id: "mail", label: "Mail", root: "/mail", home: "/mail/inbox" },
  { id: "files", label: "Drive", root: "/files", home: "/files" },
  { id: "pages", label: "Pages", root: "/pages", home: "/pages" },
  { id: "calendar", label: "Calendar", root: "/calendar", home: "/calendar" },
  { id: "meetings", label: "Meetings", root: "/meetings", home: "/meetings" },
] as const;

export type ModuleId = (typeof MODULES)[number]["id"];
export type Module = (typeof MODULES)[number];

export const moduleById = (id: ModuleId) => MODULES.find((each) => each.id === id) ?? MODULES[0];

/** Whether `place` (`/files/home`) is `root` or under it. */
export const under = (place: string, root: string) =>
  place === root || place.startsWith(`${root}/`);

/**
 * The module a path belongs to: the one whose root it is under, else Mail (every other shell
 * route is mail's). Paths are `/<workspace>/<module>/…`.
 */
export function moduleOf(pathname: string) {
  const place = `/${pathname.split("/").slice(2).join("/")}`;
  const module: ModuleId = MODULES.find((each) => under(place, each.root))?.id ?? "mail";
  return module;
}

/** A shell page that is not a module's: Settings. */
export type ShellPlace = "settings";

/** The shell page a path shows, or undefined for a module's page. Paths are `/<workspace>/…`. */
export function shellPlaceOf(pathname: string) {
  const first = pathname.split("/")[2];
  const place: ShellPlace | undefined = first === "settings" ? first : undefined;
  return place;
}

/** The module an href (path and query) shows, or undefined for Settings. */
export function moduleOfHref(href: string) {
  const { pathname } = new URL(href, "http://tab");
  return shellPlaceOf(pathname) ? undefined : moduleOf(pathname);
}
