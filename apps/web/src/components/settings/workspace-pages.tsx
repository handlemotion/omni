import type { OnboardingDomain, Workspace, WorkspaceMember } from "@omni/client";
import {
  IconArrowRight,
  IconPlus,
  IconCircleX,
  IconGlobe,
  IconInbox,
  IconList,
  IconSend,
  IconTrash,
  IconUserCog,
  IconUserMinus,
} from "@/components/icons/central";
import { cn } from "cn";
import { type CSSProperties, useState } from "react";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { Skeleton } from "skullet/react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RenewField } from "@/components/ui/copy-field";
import { DnsRecordsTable } from "@/components/domain/dns-records-table";
import type { DnsRecord as TableRecord } from "@/components/domain/domain-registry-utils";
import { appToast } from "@/components/ui/toast";
import {
  useAddDomain,
  useCheckDomain,
  useOnboarding,
  useRemoveDomain,
  useRotateChallenge,
  useTransferDomain,
} from "@/hooks/use-onboarding.ts";
import { challengePasses, recordPasses, rememberedChallenge } from "@/lib/onboarding.ts";
import {
  useCancelInvitation,
  useInvitations,
  useMembers,
  useRemoveMember,
  useChangeWorkspaceHandle,
  useRenameWorkspace,
  useResendInvitation,
  useUpdateMemberRole,
} from "@/hooks/use-organization.ts";
import { useWorkspaceMailboxes } from "@/hooks/use-mailbox-members.ts";
import { useWorkspaceMembers } from "@/hooks/use-workspace-admin.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useRemoveWorkspaceLogo, useUploadWorkspaceLogo } from "@/hooks/use-pictures.ts";
import { useWorkspaces } from "@/hooks/use-workspaces.ts";
import { NameInputRow, PersonAvatar } from "./account-pages";
import { MAILBOX_STATUS, useMailboxDomains } from "./mailbox-pages";
import { type InboxOwner, NewMailboxDialog, useOwnInboxCreation } from "./new-mailbox-dialog";
import { InviteDialog } from "./invite-dialog";
import { JoinRequestsSection } from "./join-requests-section";
import { UnassignedInboxesSection } from "./unassigned-inboxes";
import { SettingsAddRow } from "./kit/settings-add-row";
import {
  SettingsEmptyState,
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "./kit/settings-layout";
import { SettingsAvatarRow } from "./kit/settings-avatar-row";
import { SettingsRow } from "./kit/settings-row";
import { SettingsRowMenu } from "./kit/settings-row-menu";
import {
  SettingsConfirmDialog,
  SettingsFormDialog,
  SettingsListDialog,
} from "./kit/settings-stacked-dialog";
import { SettingsValueRow } from "./kit/settings-value-row";
import { DAY } from "@/lib/dates.ts";

function roleLabel(role: string) {
  const first = role.split(",")[0]?.trim() ?? role;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

type MemberList = NonNullable<ReturnType<typeof useMembers>["data"]>["members"];
const SAMPLE_PEOPLE = ["Sample person", "Another person", "Third person"].map((name, i) => ({
  id: `sample-${i}`,
  name,
  email: `person${i}@example.com`,
}));
const SAMPLE_MEMBERS = SAMPLE_PEOPLE.map((p) => ({
  id: p.id,
  role: "member",
  user: { name: p.name, email: p.email, image: null },
})) as unknown as MemberList;

const toHandle = (value: string) =>
  value
    .toLowerCase()
    .replaceAll(/[^a-z0-9-]+/gu, "-")
    .replaceAll(/-{2,}/gu, "-")
    .replace(/^-/u, "");

/** Owners and admins manage the workspace; Better Auth may store several roles. */
import { isManager } from "@/lib/roles.ts";
export { isManager };

/** The active workspace's square mark at `size` px: its logo, or its initial. */
export function WorkspaceAvatar({ workspace, size }: { workspace: Workspace; size: number }) {
  return (
    <Avatar
      isSquare
      src={workspace.logo}
      initials={size >= 20 ? workspace.name.slice(0, 1).toUpperCase() : undefined}
      className={cn(
        "text-foreground outline-0",
        workspace.logo
          ? size >= 20
            ? "bg-accent"
            : "bg-muted"
          : "bg-background ring-1 ring-foreground/8",
      )}
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
    />
  );
}

export function GeneralPage() {
  const { member } = useMember();
  const workspaces = useWorkspaces();
  const rename = useRenameWorkspace();
  const changeHandle = useChangeWorkspaceHandle();
  const uploadLogo = useUploadWorkspaceLogo();
  const removeLogo = useRemoveWorkspaceLogo();
  const canManage = isManager(member.role);
  const active = workspaces.data?.workspaces.find((workspace) => workspace.id === member.orgId);

  return (
    <SettingsSections>
      <SettingsSection title="Workspace">
        <Skeleton id="settings-workspace" data={active} label="Loading workspace">
          {(workspace) => (
            <SettingsGroup>
              {canManage && (
                <SettingsAvatarRow
                  label="Logo"
                  description="Shown in the switcher. PNG, JPEG, WebP or GIF, up to 2 MB"
                  avatar={<WorkspaceAvatar workspace={workspace} size={32} />}
                  hasImage={!!workspace.logo}
                  busy={uploadLogo.isPending || removeLogo.isPending}
                  onUpload={(file) =>
                    uploadLogo.mutate(file, {
                      onError: (error) =>
                        appToast.error(error.message || "That logo didn't upload."),
                    })
                  }
                  onRemove={() =>
                    removeLogo.mutate(undefined, {
                      onError: () => appToast.error("The logo could not be removed."),
                    })
                  }
                />
              )}
              {canManage ? (
                <NameInputRow
                  id="settings-workspace-name"
                  label="Name"
                  saved={workspace.name}
                  message="Workspace name changed"
                  saving={rename.isPending}
                  onSave={(name) =>
                    rename.mutate(name, {
                      onError: () => appToast.error("The workspace could not be renamed."),
                    })
                  }
                />
              ) : (
                <SettingsValueRow label="Name" value={workspace.name} />
              )}
              {canManage ? (
                <NameInputRow
                  id="settings-workspace-handle"
                  label="Handle"
                  saved={workspace.slug}
                  message="Workspace handle changed"
                  normalize={toHandle}
                  finalize={(handle) => handle.replace(/-+$/u, "")}
                  saving={changeHandle.isPending}
                  onSave={(handle) =>
                    changeHandle.mutate(handle, {
                      onError: (error) =>
                        appToast.error(error.message || "That handle could not be used."),
                    })
                  }
                />
              ) : (
                <SettingsValueRow label="Handle" value={workspace.slug} />
              )}
            </SettingsGroup>
          )}
        </Skeleton>
      </SettingsSection>

      {canManage ? (
        <DomainsSection />
      ) : (
        <SettingsSection title="Domains">
          <SettingsEmptyState
            variant="restricted"
            title="Owners and admins only"
            description="Ask one to add a domain."
          />
        </SettingsSection>
      )}
    </SettingsSections>
  );
}

function domainState(domain: OnboardingDomain) {
  if (domain.status === "expired") return { label: "Expired", intent: "danger" } as const;
  if (domain.status === "pending") return { label: "Pending", intent: "secondary" } as const;
  if (domain.challenge && !domain.challenge.verified)
    return { label: "Ownership lost", intent: "danger" } as const;
  if (!domain.records.every(recordPasses))
    return { label: "Needs attention", intent: "warning" } as const;
  return { label: "Verified", intent: "success" } as const;
}

type DomainDialog =
  | { kind: "add" }
  | { kind: "records"; domainId: string }
  | { kind: "move"; domainId: string }
  | { kind: "remove"; domainId: string };

function DomainsSection() {
  const { member } = useMember();
  const onboarding = useOnboarding();
  const workspaces = useWorkspaces();
  const [dialog, setDialog] = useState<DomainDialog | null>(null);
  const close = () => setDialog(null);
  const domains = onboarding.data?.domains;
  const target =
    dialog && dialog.kind !== "add" ? domains?.find((d) => d.id === dialog.domainId) : undefined;
  const isOwner = /\bowner\b/.test(member.role);
  const destinations = (workspaces.data?.workspaces ?? []).filter(
    (w) => w.id !== member.orgId && isManager(w.role),
  );

  return (
    <SettingsSection title="Domains">
      <Skeleton id="settings-domains" data={domains} sample={[]} label="Loading domains">
        {(list) =>
          list.length === 0 ? (
            <SettingsEmptyState
              title="No domains yet"
              action={
                <Button size="sm" intent="outline" onPress={() => setDialog({ kind: "add" })}>
                  <IconPlus data-slot="icon" />
                  Add a domain
                </Button>
              }
            />
          ) : (
            <SettingsGroup>
              <SettingsAddRow label="Add a domain" onPress={() => setDialog({ kind: "add" })} />
              {list.map((domain) => {
                const state = domainState(domain);
                return (
                  <SettingsRow
                    key={domain.id}
                    icon={IconGlobe}
                    label={domain.domain}
                    description={
                      domain.provider === "purelymail"
                        ? "Hosted by Purelymail"
                        : "Your own mail host"
                    }
                    control={
                      <>
                        <Badge intent={state.intent}>{state.label}</Badge>
                        <SettingsRowMenu
                          label={`Actions for ${domain.domain}`}
                          items={[
                            {
                              icon: IconList,
                              label: "DNS records",
                              onAction: () => setDialog({ kind: "records", domainId: domain.id }),
                            },
                            ...(domain.status === "verified" && destinations.length > 0
                              ? [
                                  {
                                    icon: IconArrowRight,
                                    label: "Move to workspace",
                                    onAction: () =>
                                      setDialog({ kind: "move", domainId: domain.id }),
                                  },
                                ]
                              : []),
                            ...(isOwner || domain.status !== "verified"
                              ? [
                                  {
                                    icon: IconTrash,
                                    label: "Remove domain",
                                    danger: true,
                                    onAction: () =>
                                      setDialog({ kind: "remove", domainId: domain.id }),
                                  },
                                ]
                              : []),
                          ]}
                        />
                      </>
                    }
                  />
                );
              })}
            </SettingsGroup>
          )
        }
      </Skeleton>
      <AddDomainDialog
        isOpen={dialog?.kind === "add"}
        onClose={close}
        onAdded={(domainId) => setDialog({ kind: "records", domainId })}
      />
      {dialog?.kind === "records" && target && (
        <DomainRecordsDialog domain={target} onClose={close} />
      )}
      <MoveDomainDialog
        domain={dialog?.kind === "move" ? target : undefined}
        destinations={destinations}
        onClose={close}
      />
      <RemoveDomainDialog domain={dialog?.kind === "remove" ? target : undefined} onClose={close} />
    </SettingsSection>
  );
}

function AddDomainDialog(props: {
  isOpen: boolean;
  onClose: () => void;
  onAdded: (domainId: string) => void;
}) {
  const add = useAddDomain();
  const [name, setName] = useState("");
  const domain = name.trim();
  return (
    <SettingsFormDialog
      isOpen={props.isOpen}
      onOpenChange={(open) => !open && props.onClose()}
      title="Add a domain"
      description="Next, you add its DNS records to prove it's yours."
      action="Add"
      disabled={!domain}
      saving={add.isPending}
      onSubmit={() =>
        add.mutate(domain, {
          onSuccess: (added) => {
            setName("");
            props.onAdded(added.id);
          },
          onError: (error) => appToast.error(error.message || "That domain could not be added."),
        })
      }
    >
      <TextField isRequired autoFocus value={name} onChange={setName}>
        <Label>Domain</Label>
        <Input placeholder="example.com" autoComplete="off" autoCapitalize="none" />
      </TextField>
    </SettingsFormDialog>
  );
}

function MoveDomainDialog(props: {
  domain: OnboardingDomain | undefined;
  destinations: Workspace[];
  onClose: () => void;
}) {
  const transfer = useTransferDomain();
  const inboxes = useWorkspaceMailboxes(!!props.domain);
  const [shown, setShown] = useState(props.domain);
  if (props.domain && props.domain !== shown) setShown(props.domain);
  const [selectedId, setSelectedId] = useState<string>("");
  const targetId = props.destinations.some((w) => w.id === selectedId)
    ? selectedId
    : (props.destinations[0]?.id ?? "");
  const target = props.destinations.find((w) => w.id === targetId);
  const mailboxCount = shown
    ? (inboxes.data?.inboxes.filter(
        (m) => m.address.toLowerCase().split("@")[1] === shown.domain.toLowerCase(),
      ).length ?? 0)
    : 0;
  return (
    <SettingsFormDialog
      isOpen={!!props.domain}
      onOpenChange={(open) => !open && props.onClose()}
      title={`Move ${shown?.domain ?? "domain"}`}
      description={
        mailboxCount > 0
          ? `Moves this domain and its ${mailboxCount} ${mailboxCount === 1 ? "inbox" : "inboxes"}.`
          : undefined
      }
      action="Move domain"
      disabled={!shown || !target}
      saving={transfer.isPending}
      onSubmit={() =>
        shown &&
        target &&
        transfer.mutate(
          { id: shown.id, organizationId: target.id },
          {
            onSuccess: () => {
              props.onClose();
              appToast.success(`${shown.domain} moved to ${target.name}`);
            },
            onError: (error) =>
              appToast.error(error.message || `${shown.domain} could not be moved.`),
          },
        )
      }
    >
      <Select value={targetId} onChange={(next) => next && setSelectedId(String(next))}>
        <Label>Workspace</Label>
        <SelectTrigger />
        <SelectContent items={props.destinations}>
          {(workspace) => (
            <SelectItem id={workspace.id} textValue={workspace.name}>
              <WorkspaceAvatar workspace={workspace} size={16} />
              {workspace.name}
            </SelectItem>
          )}
        </SelectContent>
      </Select>
    </SettingsFormDialog>
  );
}

function RemoveDomainDialog(props: { domain: OnboardingDomain | undefined; onClose: () => void }) {
  const remove = useRemoveDomain();
  const [shown, setShown] = useState(props.domain);
  if (props.domain && props.domain !== shown) setShown(props.domain);
  const verified = shown?.status === "verified";
  return (
    <SettingsConfirmDialog
      isOpen={!!props.domain}
      onOpenChange={(open) => !open && props.onClose()}
      title={`Remove ${shown?.domain ?? "domain"}?`}
      description={
        verified
          ? "Another workspace can claim it once it's removed. Its mailboxes must be removed first."
          : "It stops waiting for DNS. You can add it again later."
      }
      action="Remove domain"
      saving={remove.isPending}
      onConfirm={() =>
        shown &&
        remove.mutate(shown.id, {
          onSuccess: () => {
            props.onClose();
            appToast.success(`${shown.domain} removed`);
          },
          onError: (error) =>
            appToast.error(error.message || `${shown.domain} could not be removed.`),
        })
      }
    />
  );
}

function shownRecords(domain: OnboardingDomain) {
  const challenge: TableRecord[] = domain.challenge
    ? [
        {
          type: domain.challenge.type,
          name: domain.challenge.name,
          value: rememberedChallenge(domain) ?? "",
          purpose: "ownership",
          required: true,
          status: challengePasses(domain) ? "valid" : "pending",
        },
      ]
    : [];
  return [
    ...challenge,
    ...domain.records.map((record) => {
      const result: TableRecord = {
        type: record.type,
        name: record.name,
        value:
          record.diagnostic?.suggestion ??
          (record.priority !== undefined ? `${record.priority} ${record.value}` : record.value),
        purpose: record.check === "ownership" ? "ownership" : "routing",
        required: true,
        status: recordPasses(record) ? "valid" : "pending",
      };
      return result;
    }),
  ] satisfies TableRecord[];
}

function DomainRecordsDialog(props: { domain: OnboardingDomain; onClose: () => void }) {
  const { domain } = props;
  const check = useCheckDomain();
  const rotate = useRotateChallenge();
  const own = useOwnInboxCreation(domain.id);
  const mailboxes = useOnboarding().data?.mailboxes;
  const firstInbox =
    own.personal &&
    own.domains.some((d) => d.id === domain.id) &&
    mailboxes?.every((m) => !m.address.toLowerCase().endsWith(`@${domain.domain}`));
  return (
    <SettingsListDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title={domain.domain}
      description="The records at your DNS host. Each must stay in place for mail to flow."
      footer={
        <>
          <Button
            intent="outline"
            isPending={check.isPending}
            onPress={() =>
              check.mutate(domain.id, {
                onError: (error) =>
                  appToast.error(error.message || "The records were not checked."),
              })
            }
          >
            Check records
          </Button>
          {firstInbox && <Button onPress={own.open}>Create your inbox</Button>}
          {own.dialog}
        </>
      }
    >
      <DnsRecordsTable
        records={shownRecords(domain)}
        renderValue={(record) => {
          if (record.purpose !== "ownership" || record.value !== "" || !domain.challenge)
            return undefined;
          return record.status === "valid" ? (
            <span className="text-xs/4 text-muted-foreground">In your DNS</span>
          ) : (
            <RenewField
              placeholder="Hidden"
              tooltip="Show a new value. It replaces the old one."
              isPending={rotate.isPending}
              onPress={() =>
                rotate.mutate(domain.id, {
                  onError: (error) => appToast.error(error.message || "A new value was not made."),
                })
              }
            />
          );
        }}
      />
    </SettingsListDialog>
  );
}

export type Role = "member" | "admin";

const ROLE_OPTIONS: { label: string; value: Role }[] = [
  { label: "Member", value: "member" },
  { label: "Admin", value: "admin" },
];

function RoleBadge({ role }: { role: string }) {
  return <Badge intent="secondary">{roleLabel(role)}</Badge>;
}

type PeopleDialog =
  | { kind: "invite" }
  | { kind: "role"; memberId: string; name: string; role: Role }
  | { kind: "remove"; memberId: string; name: string }
  | { kind: "revoke"; invitationId: string; email: string }
  | { kind: "inbox"; person: InboxOwner };

function InboxDescription({ person }: { person: WorkspaceMember }) {
  const addresses = [...person.inboxes, ...person.sharedInboxes].map((inbox) => inbox.address);
  const [first] = addresses;
  if (!first) return "No inbox";
  const status = person.inboxes[0] && MAILBOX_STATUS[person.inboxes[0].status];
  return (
    <>
      {first}
      {addresses.length > 1 && ` and ${addresses.length - 1} more`}
      {status && (
        <span className={cn(status.intent === "danger" && "text-danger-subtle-foreground")}>
          {` · ${status.label}`}
        </span>
      )}
    </>
  );
}

type MemberRow = NonNullable<ReturnType<typeof useMembers>["data"]>["members"][number];

function memberMenu(
  person: MemberRow,
  name: string,
  can: { inbox: boolean; manage: boolean; self: boolean; open: (dialog: PeopleDialog) => void },
) {
  const inbox = {
    icon: IconInbox,
    label: "Create inbox",
    onAction: () =>
      can.open({
        kind: "inbox",
        person: { id: person.id, name, email: person.user.email, isYou: can.self },
      }),
  };
  const role = {
    icon: IconUserCog,
    label: "Change role",
    onAction: () =>
      can.open({
        kind: "role",
        memberId: person.id,
        name,
        role: person.role.includes("admin") ? "admin" : "member",
      }),
  };
  const remove = {
    icon: IconUserMinus,
    label: "Remove from workspace",
    danger: true,
    onAction: () => can.open({ kind: "remove", memberId: person.id, name }),
  };
  return [...(can.inbox ? [inbox] : []), ...(can.manage ? [role, remove] : [])];
}

function PersonRow(props: {
  person: MemberRow;
  self: boolean;
  inboxes: WorkspaceMember | undefined;
  canManage: boolean;
  canCreateInbox: boolean;
  open: (dialog: PeopleDialog) => void;
}) {
  const { person, self, inboxes } = props;
  const name = person.user.name || person.user.email;
  const editable = props.canManage && !self && !person.role.includes("owner");
  const items = memberMenu(person, name, {
    inbox: props.canCreateInbox,
    manage: editable,
    self,
    open: props.open,
  });
  return (
    <SettingsRow
      avatar={<PersonAvatar name={name} image={person.user.image} />}
      label={name}
      hint={self ? "you" : undefined}
      description={
        inboxes ? (
          <InboxDescription person={inboxes} />
        ) : person.user.name ? (
          person.user.email
        ) : undefined
      }
      control={
        <>
          <RoleBadge role={person.role} />
          {items.length > 0 && <SettingsRowMenu label={`Actions for ${name}`} items={items} />}
        </>
      }
    />
  );
}

export function PeoplePage() {
  const { member: me } = useMember();
  const members = useMembers();
  const invitations = useInvitations();
  const remove = useRemoveMember();
  const cancel = useCancelInvitation();
  const resend = useResendInvitation();
  const canManage = isManager(me.role);
  const team = useWorkspaceMembers(canManage);
  const domains = useMailboxDomains();
  const pending = invitations.data?.filter((invitation) => invitation.status === "pending");
  const [dialog, setDialog] = useState<PeopleDialog | null>(null);
  const close = () => setDialog(null);
  const rows = canManage && !team.data ? undefined : members.data?.members;
  const canCreateInbox = canManage && !!domains && domains.length > 0;

  return (
    <SettingsSections>
      <SettingsSection title="Members">
        <Skeleton id="settings-members" data={rows} sample={SAMPLE_MEMBERS} label="Loading members">
          {(list) => (
            <SettingsGroup>
              {canManage && (
                <SettingsAddRow
                  label="Invite member"
                  onPress={() => setDialog({ kind: "invite" })}
                />
              )}
              {list.map((person) => (
                <PersonRow
                  key={person.id}
                  person={person}
                  self={person.id === me.id}
                  inboxes={team.data?.members.find((m) => m.id === person.id)}
                  canManage={canManage}
                  canCreateInbox={canCreateInbox}
                  open={setDialog}
                />
              ))}
            </SettingsGroup>
          )}
        </Skeleton>
      </SettingsSection>

      {canManage && <UnassignedInboxesSection />}

      <JoinRequestsSection canManage={canManage} />

      <SettingsSection title="Invited">
        <Skeleton id="settings-invitations" data={pending} sample={[]} label="Loading invitations">
          {(list) =>
            list.length === 0 ? (
              <SettingsEmptyState
                title="No pending invitations"
                description="People you invite appear here until they join."
              />
            ) : (
              <SettingsGroup>
                {list.map((invitation) => (
                  <SettingsRow
                    key={invitation.id}
                    label={invitation.email}
                    description={`Expires ${DAY.format(new Date(invitation.expiresAt))}`}
                    control={
                      <>
                        <RoleBadge role={invitation.role ?? "member"} />
                        {canManage && (
                          <SettingsRowMenu
                            label={`Actions for ${invitation.email}`}
                            items={[
                              {
                                icon: IconSend,
                                label: "Resend invitation",
                                onAction: () => {
                                  resend.mutate(invitation.id, {
                                    onSuccess: () =>
                                      appToast.success(
                                        `Invitation sent again to ${invitation.email}`,
                                      ),
                                    onError: (error) =>
                                      appToast.error(
                                        error.message || "The invitation was not sent again.",
                                      ),
                                  });
                                },
                              },
                              {
                                icon: IconCircleX,
                                label: "Revoke invitation",
                                danger: true,
                                onAction: () =>
                                  setDialog({
                                    kind: "revoke",
                                    invitationId: invitation.id,
                                    email: invitation.email,
                                  }),
                              },
                            ]}
                          />
                        )}
                      </>
                    }
                  />
                ))}
              </SettingsGroup>
            )
          }
        </Skeleton>
      </SettingsSection>

      <InviteDialog isOpen={dialog?.kind === "invite"} onClose={close} />
      {dialog?.kind === "role" && <RoleDialog key={dialog.memberId} {...dialog} onClose={close} />}
      {dialog?.kind === "inbox" && domains && (
        <NewMailboxDialog domains={domains} person={dialog.person} onClose={close} />
      )}
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "remove"}
        onOpenChange={(open) => !open && close()}
        title="Remove from workspace?"
        description={`${dialog?.kind === "remove" ? dialog.name : "They"} loses access to this workspace and its mailboxes.`}
        action="Remove"
        saving={remove.isPending}
        onConfirm={() =>
          dialog?.kind === "remove" &&
          remove.mutate(dialog.memberId, {
            onSuccess: close,
            onError: () => appToast.error(`${dialog.name} could not be removed.`),
          })
        }
      />
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "revoke"}
        onOpenChange={(open) => !open && close()}
        title="Revoke invitation?"
        description={`${dialog?.kind === "revoke" ? dialog.email : "This person"} can no longer join with this invitation.`}
        action="Revoke"
        saving={cancel.isPending}
        onConfirm={() =>
          dialog?.kind === "revoke" &&
          cancel.mutate(dialog.invitationId, {
            onSuccess: close,
            onError: () => appToast.error("The invitation could not be revoked."),
          })
        }
      />
    </SettingsSections>
  );
}

export function RoleSelect({ value, onChange }: { value: Role; onChange: (role: Role) => void }) {
  return (
    <Select
      value={value}
      onChange={(next) => {
        const option = ROLE_OPTIONS.find((role) => role.value === next);
        if (option) onChange(option.value);
      }}
    >
      <Label>Role</Label>
      <SelectTrigger />
      <SelectContent items={ROLE_OPTIONS}>
        {(role) => (
          <SelectItem id={role.value} textValue={role.label}>
            {role.label}
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}

function RoleDialog(props: { memberId: string; name: string; role: Role; onClose: () => void }) {
  const update = useUpdateMemberRole();
  const [role, setRole] = useState<Role>(props.role);
  return (
    <SettingsFormDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title="Change role"
      description={`Admins can invite people and decide who sees each mailbox. ${props.name} is a ${roleLabel(props.role).toLowerCase()} now.`}
      action="Save"
      disabled={role === props.role}
      saving={update.isPending}
      onSubmit={() =>
        update.mutate(
          { memberId: props.memberId, role },
          {
            onSuccess: props.onClose,
            onError: () => appToast.error("The role could not be changed."),
          },
        )
      }
    >
      <RoleSelect value={role} onChange={setRole} />
    </SettingsFormDialog>
  );
}
