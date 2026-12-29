import { workspaceLabel, type Workspace } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import { useLocation } from "@tanstack/react-router";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import {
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
import { Avatar } from "@/components/ui/avatar";
import { Loader } from "@/components/ui/loader";
import { Menu, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SidebarItemTrigger } from "@/components/ui/sidebar";
import { appToast } from "@/components/ui/toast";
import { isManager } from "@/lib/roles.ts";
import { useBilling } from "@/hooks/use-billing.ts";
import { useOnboarding } from "@/hooks/use-onboarding";
import { useMember, useSignOut } from "@/hooks/use-session.ts";
import { isSettingsPath, rememberAppHref, useOpenSettings } from "@/hooks/use-settings.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import { useOpenWorkspace, useWorkspaces } from "@/hooks/use-workspaces.ts";
import { workspaceHome } from "@/lib/workspaces.ts";

export function WorkspaceMark({ workspace, size }: { workspace: Workspace; size: number }) {
  return (
    <Avatar
      isSquare
      src={workspace.logo}
      initials={workspace.name.slice(0, 1).toUpperCase()}
      className={
        workspace.logo
          ? "overflow-hidden text-foreground outline-0 [--avatar-radius:30%]"
          : "bg-accent text-foreground outline-0 [--avatar-radius:30%]"
      }
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
    />
  );
}

function TriggerMark(props: { workspace: Workspace; busy: boolean; size?: number }) {
  const size = props.size ?? 18;
  return (
    <span className="grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      {props.busy ? (
        <Loader className="size-icon text-muted-foreground" />
      ) : (
        <WorkspaceMark workspace={props.workspace} size={size} />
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
 * The workspace switcher: in a phone's top bar, the workspace's mark alone; `named` (the sidebar),
 * a row with its name, on the line of the views' names, whose menu opens upwards `atFoot`. Its menu:
 * every workspace (the current one checked) and New workspace; account, workspace and connection
 * settings; a company's Invite members and Upgrade for those who manage it; Log out. With
 * `workspacesOnly` (settings' nav), a row with the name, only the workspaces and New workspace,
 * and `onChoose` decides what choosing one does.
 */
export function WorkspaceSwitcher({
  named = false,
  atFoot = false,
  workspacesOnly = false,
  onChoose,
  pending = false,
}: {
  named?: boolean;
  atFoot?: boolean;
  workspacesOnly?: boolean;
  onChoose?: (workspace: Workspace) => void;
  pending?: boolean;
}) {
  const { member, user } = useMember();
  const workspaces = useWorkspaces().data?.workspaces ?? [];
  const openWorkspace = useOpenWorkspace();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const inSettings = useLocation({ select: (location) => isSettingsPath(location.pathname) });
  const canCreate = useOnboarding({ enabled: opened }).data?.canCreateOrganization === true;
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
      onSuccess: () => {
        if (inSettings) rememberAppHref(workspaceHome(workspace.slug));
      },
      onError: () => appToast.error("The workspace could not be opened."),
    });
  };

  const menu = (
    <WorkspaceMenu
      anchor={rowBox}
      placement={atFoot ? "top start" : "bottom start"}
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

  const showName = workspacesOnly || named;
  return (
    <div ref={row} className="flex min-w-0 shrink-0 items-center">
      <MenuTrigger onOpenChange={(open) => open && setOpened(true)}>
        <SidebarItemTrigger
          aria-label={`Switch workspace, currently ${label(active)}`}
          className={workspacesOnly ? undefined : named ? NAMED : MARK}
        >
          <TriggerMark
            workspace={active}
            busy={openWorkspace.isPending || pending}
            size={showName ? 18 : 24}
          />
          {showName && <span className="min-w-0 truncate">{label(active)}</span>}
          {showName && (
            <IconChevronsUpDown
              className={`ms-auto shrink-0 text-subtle-foreground group-hover/sidebar-item:text-foreground group-aria-expanded/sidebar-item:text-foreground ${named ? "size-4" : "-me-[1.5px] size-3.5"}`}
            />
          )}
        </SidebarItemTrigger>
        {menu}
      </MenuTrigger>
    </div>
  );
}

const MARK =
  "size-6 justify-center rounded-md p-0 transition-opacity hover:bg-transparent hover:opacity-80 aria-expanded:bg-transparent aria-expanded:opacity-80";
const NAMED =
  "gap-[9px] rounded-[10px] ps-[9px] hover:[--btn-overlay:var(--hover)] aria-expanded:[--btn-bg:var(--shell-current)] aria-expanded:[--btn-overlay:var(--shell-current)]";

function WorkspaceMenu(props: {
  anchor: { getBoundingClientRect: () => DOMRect };
  placement: "top start" | "bottom start";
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
          className="pe-2"
        >
          <WorkspaceMark workspace={workspace} size={18} />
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
    (plan.plan === "free" ||
      plan.readOnly ||
      !plan.subscription ||
      plan.subscription.status === "trialing");
  const openSettings = useOpenSettings();
  return (
    <>
      <MenuSeparator />
      <MenuItem id="account" textValue="Account settings" onAction={() => openSettings("account")}>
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
      <MenuItem id="connections" textValue="Connections" onAction={() => openSettings("inboxes")}>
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
