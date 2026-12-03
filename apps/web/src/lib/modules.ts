/** The workspace's modules, as the shell switches between them. */
export type ModuleId = "mail" | "files" | "pages" | "calendar" | "meetings";

const under = (pathname: string, root: string) =>
  pathname === root || pathname.startsWith(`${root}/`);

/** The module a path belongs to: Drive's, Pages', Calendar's and Meetings' own paths, else Mail
 *  (every other shell route is mail's). Paths are `/<workspace>/<module>/…`. */
export function moduleOf(pathname: string) {
  const place = `/${pathname.split("/").slice(2).join("/")}`;
  const found = (["pages", "files", "calendar", "meetings"] as const).find((id) =>
    under(place, `/${id}`),
  );
  const module: ModuleId = found ?? "mail";
  return module;
}

/** A shell page that is not a module's: Notifications and Settings. */
export type ShellPlace = "notifications" | "settings";

/** The shell page a path shows, or undefined for a module's page. Paths are `/<workspace>/…`. */
export function shellPlaceOf(pathname: string) {
  const first = pathname.split("/")[2];
  const place: ShellPlace | undefined =
    first === "notifications" || first === "settings" ? first : undefined;
  return place;
}

/** The module an href (path and query) shows, or undefined for Notifications and Settings. */
export function moduleOfHref(href: string) {
  const { pathname } = new URL(href, "http://tab");
  return shellPlaceOf(pathname) ? undefined : moduleOf(pathname);
}
