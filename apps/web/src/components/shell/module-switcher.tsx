import { workspaceLabel, type Workspace } from "@omni/client";
import { useLocation, useNavigate, useRouter, useSearch } from "@tanstack/react-router";
import {
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  IconChevronDown,
  IconChevronsUpDown,
  IconCircleCheckFilled,
  IconConnections,
  IconLogOut,
  IconPlus,
  IconSettings,
  IconUpgrade,
  IconUserAdd,
  IconUserRound,
} from "@/components/icons/central";
import {
  IconCalendarFlat,
  IconDocumentFlat,
  IconEnvelopeFlat,
  IconFolderFlat,
  IconMicrophoneFlat,
} from "@/components/icons/modules";
import { Avatar } from "@/components/ui/avatar";
import { Loader } from "@/components/ui/loader";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SidebarItemTrigger } from "@/components/ui/sidebar";
import { appToast } from "@/components/ui/toast";
import { isManager } from "@/components/settings/workspace-pages";
import { useBilling } from "@/hooks/use-billing.ts";
import { useMeetingsEnabled } from "@/hooks/use-meetings.ts";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useMember, useSignOut } from "@/hooks/use-session.ts";
import { useOpenSettings } from "@/hooks/use-settings.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import { useShellTabs } from "@/hooks/use-shell-tabs.tsx";
import { useOpenWorkspace, useWorkspaceSlug, useWorkspaces } from "@/hooks/use-workspaces.ts";
import { moduleOf, type ModuleId } from "@/lib/modules.ts";
import { workspaceHref } from "@/lib/workspaces.ts";

interface Module {
  id: ModuleId;
  label: string;
  icon: ComponentType<{ className?: string }>;
  home:
    | "/$workspace/mail/inbox"
    | "/$workspace/files"
    | "/$workspace/pages"
    | "/$workspace/calendar"
    | "/$workspace/meetings";
}

const MAIL: Module = {
  id: "mail",
  label: "Mail",
  icon: IconEnvelopeFlat,
  home: "/$workspace/mail/inbox",
};
const DRIVE: Module = {
  id: "files",
  label: "Drive",
  icon: IconFolderFlat,
  home: "/$workspace/files",
};
const PAGES: Module = {
  id: "pages",
  label: "Pages",
  icon: IconDocumentFlat,
  home: "/$workspace/pages",
};
const CALENDAR: Module = {
  id: "calendar",
  label: "Calendar",
  icon: IconCalendarFlat,
  home: "/$workspace/calendar",
};
const MEETINGS: Module = {
  id: "meetings",
  label: "Meetings",
  icon: IconMicrophoneFlat,
  home: "/$workspace/meetings",
};
const BY_ID = {
  mail: MAIL,
  files: DRIVE,
  pages: PAGES,
  calendar: CALENDAR,
  meetings: MEETINGS,
} as const;

export { moduleOf, type ModuleId };

/** Where a module's paths start in a workspace: Back from settings lands here after a switch. */
export function moduleHome(pathname: string, workspace: string) {
  return BY_ID[moduleOf(pathname)].home.replace("$workspace", encodeURIComponent(workspace));
}

export function useCurrentModule() {
  return useLocation({ select: (location) => moduleOf(location.pathname) });
}

/**
 * The module whose nav the sidebar shows: the one on screen, but while `keep` holds (a page of
 * no module's, such as Notifications) the module you were in.
 */
export function useNavModule(keep: boolean) {
  const shown = useCurrentModule();
  const [kept, setKept] = useState(shown);
  if (!keep && kept !== shown) setKept(shown);
  return keep ? kept : shown;
}

export function WorkspaceMark({ workspace, size }: { workspace: Workspace; size: number }) {
  return (
    <Avatar
      isSquare
      src={workspace.logo}
      initials={workspace.name.slice(0, 1).toUpperCase()}
      className={
        workspace.logo
          ? "bg-muted text-foreground outline-0 mix-blend-tint"
          : "bg-background text-foreground outline-0 ring-1 ring-foreground/8"
      }
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
    />
  );
}

function TriggerMark(props: { workspace: Workspace; busy: boolean }) {
  return (
    <span className="grid size-icon shrink-0 place-items-center">
      {props.busy ? (
        <Loader className="size-icon text-muted-foreground" />
      ) : (
        <span className="-m-[1.5px]">
          <WorkspaceMark workspace={props.workspace} size={18} />
        </span>
      )}
    </span>
  );
}

function Label({ name, current }: { name: string; current: boolean }) {
  return (
    <MenuLabel className="col-[2/-1] flex min-w-0 items-center justify-between gap-3">
      <span className="truncate">{name}</span>
      {current && <IconCircleCheckFilled className="size-4 shrink-0 text-primary" />}
    </MenuLabel>
  );
}

/**
 * Where a module opens from the module strip, `g f` and the phone's sheet: the page the tab in
 * front last showed in it, else its home, keeping the mailbox shown in mail (it rides along both
 * ways, so coming back to Mail shows the same one).
 */
export function useModuleHref() {
  const workspace = useWorkspaceSlug();
  const { placeIn } = useShellTabs();
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const query = mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : "";
  return (id: ModuleId) =>
    placeIn(id) ??
    `${workspaceHref(workspace, BY_ID[id].home.slice("/$workspace".length))}${query}`;
}

/** Opens a module where `useModuleHref` says, in the tab in front. */
export function useOpenModule() {
  const router = useRouter();
  const hrefOf = useModuleHref();
  return (id: ModuleId) => router.navigate({ href: hrefOf(id) });
}

export function useModules() {
  const hasMeetings = useMeetingsEnabled();
  return useMemo(
    () => [MAIL, DRIVE, PAGES, CALENDAR, ...(hasMeetings ? [MEETINGS] : [])],
    [hasMeetings],
  );
}

/**
 * The workspace switcher: the sidebar foot's, its mark and name with a chevron (`chevron`); on a
 * phone, the sidebar's top row, the mark and name hugging them (no chevron), with `end` (the bell)
 * at the row's far end. Its menu: every workspace (the current one checked) and New workspace; account,
 * workspace and connection settings; a company's Invite members and Upgrade for those who manage
 * it; Log out. With `workspacesOnly` (settings' nav), only the workspaces and New workspace, and
 * `onChoose` decides what choosing one does.
 */
export function WorkspaceSwitcher({
  end,
  workspacesOnly = false,
  chevron = false,
  onChoose,
  pending = false,
  placement = "bottom start",
}: {
  end?: ReactNode;
  workspacesOnly?: boolean;
  /** A chevron after the name, as the title bar draws it. */
  chevron?: boolean;
  onChoose?: (workspace: Workspace) => void;
  pending?: boolean;
  /** Where the menu opens: `top start` from the sidebar's foot. */
  placement?: "bottom start" | "top start";
}) {
  const { member, user } = useMember();
  const workspaces = useWorkspaces().data?.workspaces ?? [];
  const openWorkspace = useOpenWorkspace();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const canCreate = useOnboarding().data?.canCreateOrganization === true;
  const active = workspaces.find((w) => w.id === member.orgId);
  const team = !!active && isManager(member.role);
  const row = useRef<HTMLDivElement>(null);
  const rowBox = useMemo(
    () => ({ getBoundingClientRect: () => row.current?.getBoundingClientRect() ?? new DOMRect() }),
    [],
  );
  if (!active) return null;
  const label = (workspace: Workspace) => workspaceLabel(workspace, user.name);

  const choose = (workspace: Workspace) => {
    if (onChoose) return onChoose(workspace);
    if (workspace.id === member.orgId) return;
    openWorkspace.mutate(workspace, {
      onError: () => appToast.error("The workspace could not be opened."),
    });
  };

  const menu = (
    <WorkspaceMenu
      anchor={rowBox}
      placement={placement}
      workspacesOnly={workspacesOnly}
      workspaces={workspaces}
      currentId={member.orgId}
      label={label}
      onChoose={choose}
      canCreate={canCreate}
      onNew={() => void navigate({ to: "/onboarding" })}
      team={team}
      onLogOut={() => signOut.mutate()}
    />
  );

  return (
    <div ref={row} className="flex min-w-0 items-center justify-between gap-1">
      <MenuTrigger>
        <SidebarItemTrigger
          aria-label={`Switch workspace, currently ${label(active)}`}
          className={workspacesOnly ? undefined : "w-auto max-w-full shrink pe-2.25"}
        >
          <TriggerMark workspace={active} busy={openWorkspace.isPending || pending} />
          <span className="min-w-0 truncate">{label(active)}</span>
          {chevron && <IconChevronDown className="size-3.5 shrink-0 text-muted-foreground" />}
          {workspacesOnly && (
            <IconChevronsUpDown className="ms-auto -me-[1.5px] size-3.5 shrink-0 text-subtle-foreground group-hover/sidebar-item:text-foreground group-aria-expanded/sidebar-item:text-foreground" />
          )}
        </SidebarItemTrigger>
        {menu}
      </MenuTrigger>
      {end}
    </div>
  );
}

function WorkspaceMenu(props: {
  anchor: { getBoundingClientRect: () => DOMRect };
  placement: "bottom start" | "top start";
  workspacesOnly: boolean;
  workspaces: Workspace[];
  currentId: string;
  label: (workspace: Workspace) => string;
  onChoose: (workspace: Workspace) => void;
  canCreate: boolean;
  onNew: () => void;
  team: boolean;
  onLogOut: () => void;
}) {
  const { label } = props;
  return (
    <Menu
      placement={props.placement}
      popover={{
        anchor: props.anchor,
        offset: props.workspacesOnly ? 2 : 4,
        collisionPadding: 8,
        className: "w-60 min-w-(--anchor-width) max-w-[calc(100vw-16px)]",
      }}
    >
      {props.workspaces.map((workspace) => (
        <MenuItem
          key={workspace.id}
          id={workspace.id}
          textValue={label(workspace)}
          onAction={() => props.onChoose(workspace)}
          className="ps-1.5 pe-1.5"
        >
          <WorkspaceMark workspace={workspace} size={20} />
          <Label name={label(workspace)} current={workspace.id === props.currentId} />
        </MenuItem>
      ))}
      {props.canCreate && (
        <MenuItem id="new" textValue="New workspace" onAction={props.onNew}>
          <IconPlus data-slot="icon" />
          <MenuLabel>New workspace</MenuLabel>
        </MenuItem>
      )}
      {!props.workspacesOnly && <SettingsItems team={props.team} onLogOut={props.onLogOut} />}
    </Menu>
  );
}

function SettingsItems(props: { team: boolean; onLogOut: () => void }) {
  const { team } = props;
  const billing = useBilling({ enabled: team }).data;
  const plan = billing?.enabled ? billing : null;
  const upgrade =
    team &&
    !!plan?.canManage &&
    (plan.readOnly || !plan.subscription || plan.subscription.status === "trialing");
  const openSettings = useOpenSettings();
  return (
    <>
      <MenuSeparator />
      <MenuItem id="account" textValue="Account settings" onAction={() => openSettings("profile")}>
        <IconUserRound data-slot="icon" />
        <MenuLabel>Account settings</MenuLabel>
      </MenuItem>
      <MenuItem
        id="workspace"
        textValue="Workspace settings"
        aria-keyshortcuts={ariaKeyShortcuts("settings")}
        onAction={() => openSettings("general")}
      >
        <IconSettings data-slot="icon" />
        <MenuLabel>Workspace settings</MenuLabel>
      </MenuItem>
      <MenuItem id="connections" textValue="Connections" onAction={() => openSettings("accounts")}>
        <IconConnections data-slot="icon" />
        <MenuLabel>Connections</MenuLabel>
      </MenuItem>
      {(team || upgrade) && <MenuSeparator />}
      {team && (
        <MenuItem id="invite" textValue="Invite members" onAction={() => openSettings("people")}>
          <IconUserAdd data-slot="icon" />
          <MenuLabel>Invite members</MenuLabel>
        </MenuItem>
      )}
      {upgrade && (
        <MenuItem id="upgrade" textValue="Upgrade" onAction={() => openSettings("billing")}>
          <IconUpgrade data-slot="icon" />
          <MenuLabel>Upgrade</MenuLabel>
        </MenuItem>
      )}
      <MenuSeparator />
      <MenuItem id="log-out" textValue="Log out" onAction={props.onLogOut}>
        <IconLogOut data-slot="icon" />
        <MenuLabel>Log out</MenuLabel>
      </MenuItem>
    </>
  );
}
