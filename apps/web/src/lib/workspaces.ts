import { WORKSPACE_HEADER, type Member, type Workspace, type Workspaces } from "@omni/client";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, auth, call } from "./api.ts";
import { currentWorkspaceId, setCurrentWorkspaceId } from "./current-workspace.ts";
import { needsSetup } from "./onboarding.ts";
import { keys } from "./query-keys.ts";
import { authCall, sessionQuery, type Session } from "./session.ts";

/**
 * `{ activeOrganizationId, workspaces }`: every org the user belongs to with its setup step and
 * the mailboxes they can open there.
 */
export const workspacesQuery = () =>
  queryOptions({
    queryKey: keys.workspaces(),
    queryFn: ({ signal }) =>
      call(
        api.workspaces.$get(
          { query: { include: "personal", personal: "on-demand" } },
          { init: { signal } },
        ),
      ),
  });

/**
 * The workspace list, read again when the cached one lacks what is asked for: a workspace made,
 * joined or renamed since it was read must not send its URL away.
 */
export async function workspacesWith(client: QueryClient, has: (data: Workspaces) => boolean) {
  const cached = await client.ensureQueryData(workspacesQuery());
  return has(cached) ? cached : client.fetchQuery({ ...workspacesQuery(), staleTime: 0 });
}

/**
 * The workspace a URL's first segment names, by slug. `/inbox` and the other paths from before
 * workspaces were in the URL name none, so they are sent on under one (`legacyPath`).
 */
export function workspaceBySlug(data: Workspaces, slug: string) {
  return data.workspaces.find((workspace) => workspace.slug === slug);
}

/** The workspace whose member can open `mailboxId`, if the user has one. */
export function workspaceOfMailbox(data: Workspaces, mailboxId: string) {
  return data.workspaces.find((workspace) => workspace.mailboxes.some((m) => m.id === mailboxId));
}

/** `href` (`/<slug>/…`) with its workspace segment replaced by `slug`. */
export function inOtherWorkspace(href: string, slug: string) {
  return href.replace(/^\/[^/?#]*/, `/${encodeURIComponent(slug)}`);
}

/** The workspace the app opens to: the session's, else the first. */
export function homeWorkspace(data: Workspaces) {
  return (
    data.workspaces.find((workspace) => workspace.id === data.activeOrganizationId) ??
    data.workspaces[0]
  );
}

/** `/<slug>/mail/inbox`: where `/` and a workspace's own root land. */
export const workspaceHome = (slug: string) => workspaceHref(slug, "/mail/inbox");

const MAIL = new Set(["inbox", "archive", "all", "search", "compose"]);
const MAIL_MORE = new Set(["drafts", "sent", "spam", "trash"]);

/**
 * A path from before workspaces were in the URL (`/inbox/<id>`, `/settings`), put
 * under `slug`: mail's lists move under `/mail`. Null when `pathname` is no such path.
 */
export function legacyPath(slug: string, pathname: string) {
  const [first = ""] = pathname.split("/").filter(Boolean);
  const prefix = `/${encodeURIComponent(slug)}`;
  if (MAIL.has(first) || MAIL_MORE.has(first)) return `${prefix}/mail${pathname}`;
  return first === "settings" ? `${prefix}${pathname}` : null;
}

const memberIn = (workspaceId: string) => [...keys.root, "member-in", workspaceId] as const;

/**
 * Reads the user's member in each of `workspaces` other than this tab's, so switching to one shows
 * it at once (`enterWorkspace`). Cleared with the cache on sign-out and account switches.
 */
export function warmWorkspaces(client: QueryClient, workspaces: readonly Pick<Workspace, "id">[]) {
  for (const workspace of workspaces) {
    if (workspace.id === currentWorkspaceId()) continue;
    void client
      .prefetchQuery({
        queryKey: memberIn(workspace.id),
        staleTime: 5 * 60_000,
        queryFn: ({ signal }) =>
          call(
            api.me.$get(
              { query: { personal: "on-demand" } },
              { headers: { [WORKSPACE_HEADER]: workspace.id }, init: { signal } },
            ),
          ),
      })
      .catch(() => undefined);
  }
}

let activating: Promise<void> = Promise.resolve();
let activeOrgId: string | undefined;

/** Waits for any in-flight active-organization switch to commit on the server. */
export const waitForActiveWorkspace = () => activating.catch(() => undefined);

/**
 * Makes `workspace` this tab's: every API call names it, and every workspace query key carries it
 * (`query-keys.ts`), so nothing cached for another workspace can show here, and coming back to one
 * is served from its cache. The session's member is read again for this workspace; when this tab already knows it (it was here
 * before, or `warmWorkspaces` read it) it shows at once and is checked behind. The session's
 * active organization follows without holding the switch, so the next load's preloads and anything
 * that names no workspace (iOS, Better Auth's defaults) agree with this tab.
 *
 * True when this switched from another workspace, rather than opening the first one.
 */
export async function enterWorkspace(client: QueryClient, workspace: Pick<Workspace, "id">) {
  const before = currentWorkspaceId();
  if (before === workspace.id) return false;
  const session = await client.ensureQueryData(sessionQuery());
  if (session?.member) client.setQueryData(memberIn(session.member.orgId), session.member);
  setCurrentWorkspaceId(workspace.id);
  if (!session) return !!before;
  if (session.session.activeOrganizationId !== workspace.id || activeOrgId !== workspace.id) {
    const target = workspace.id;
    activeOrgId = target;
    activating = activating
      .catch(() => undefined)
      .then(() => authCall(auth.organization.setActive({ organizationId: target })))
      .then(() => {
        if (activeOrgId !== target) return undefined;
        client.setQueryData<Workspaces>(
          keys.workspaces(),
          (data) => data && { ...data, activeOrganizationId: target },
        );
        client.setQueryData<Session | null>(
          keys.session(),
          (data) =>
            data && {
              ...data,
              session: { ...data.session, activeOrganizationId: target },
            },
        );
        return undefined;
      });
    activating.catch(() => {
      if (activeOrgId === target) activeOrgId = undefined;
    });
  }
  if (session.member?.orgId === workspace.id) return !!before;
  // WARNING: a session read still out for the workspace left would answer with its member.
  await client.cancelQueries({ queryKey: keys.session(), exact: true });
  const fresh = client.fetchQuery({ ...sessionQuery(), staleTime: 0 });
  const known = client.getQueryData<Member>(memberIn(workspace.id));
  if (!known) {
    await fresh;
    return !!before;
  }
  client.setQueryData(keys.session(), { ...session, member: known });
  void fresh.catch(() => undefined);
  return !!before;
}

/** A router: navigates. */
interface Navigator {
  navigate(options: { href: string }): Promise<void>;
  state: { location: { pathname: string; search: object } };
}

/** Where the current URL is inside its workspace: `/mail/inbox/<id>` for `/<slug>/mail/inbox/<id>`. */
export function placeInWorkspace(pathname: string) {
  return `/${pathname.split("/").slice(2).join("/")}`;
}

/** Whether `place` (`/mail/inbox/<id>`) is `root` or under it. */
export const under = (place: string, root: string) =>
  place === root || place.startsWith(`${root}/`);

const LISTS = ["/mail/inbox", "/mail/archive", "/mail/drafts", "/mail/sent"];

function samePlace(router: Navigator) {
  const place = placeInWorkspace(router.state.location.pathname);
  if (under(place, "/settings")) return place;
  const { lane, unread } = router.state.location.search as { lane?: string; unread?: true };
  const list = LISTS.find((each) => under(place, each)) ?? "/mail/inbox";
  if (list !== "/mail/inbox") return list;
  if (lane) return `${list}?lane=${encodeURIComponent(lane)}`;
  return unread ? `${list}?unread=true` : list;
}

/** `place` (`/mail/inbox?lane=…`) inside the workspace with this slug. */
export const workspaceHref = (slug: string, place: string) =>
  `/${encodeURIComponent(slug)}${place}`;

const at = (workspace: Pick<Workspace, "slug">, place: string) =>
  workspaceHref(workspace.slug, place);

/**
 * Opens the workspace: onboarding if you can finish its setup, else the same place in it.
 * Onboarding names no workspace, so the session's active organization must be this one first. Its
 * route makes it this tab's workspace (`enterWorkspace`).
 */
export async function openWorkspace(
  client: QueryClient,
  router: Navigator,
  workspace: Pick<Workspace, "id" | "slug" | "role" | "setup">,
) {
  if (needsSetup(workspace)) {
    await enterWorkspace(client, workspace);
    await activating;
    await router.navigate({ href: "/onboarding" });
    return;
  }
  await router.navigate({ href: at(workspace, samePlace(router)) });
}
