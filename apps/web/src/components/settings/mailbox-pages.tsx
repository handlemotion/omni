import type { Mailbox, OrgMailbox } from "@omni/client";
import {
  IconMailbox,
  IconPlus,
  IconTrash,
  IconUserMinus,
  IconUsers,
} from "@/components/icons/central";
import { useState } from "react";
import { Skeleton } from "skullet/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { appToast } from "@/components/ui/toast";
import { useMailboxes } from "@/hooks/use-mail.ts";
import {
  useAddMailboxMember,
  useMailboxMembers,
  useRemoveMailboxMember,
  useWorkspaceMailboxes,
} from "@/hooks/use-mailbox-members.ts";
import { useOnboarding } from "@/hooks/use-onboarding.ts";
import { useMembers } from "@/hooks/use-organization.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useRemoveInbox } from "@/hooks/use-workspace-admin.ts";
import { PersonAvatar } from "./account-pages";
import { InboxesSection } from "./inboxes-section";
import { SettingsAddRow } from "./kit/settings-add-row";
import {
  SettingsEmptyState,
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "./kit/settings-layout";
import { SettingsRow } from "./kit/settings-row";
import { SettingsRowMenu } from "./kit/settings-row-menu";
import {
  SettingsConfirmDialog,
  SettingsFormDialog,
  SettingsListDialog,
} from "./kit/settings-stacked-dialog";
import { isManager } from "./workspace-pages";
import { NewMailboxDialog } from "./new-mailbox-dialog";

function mailboxName(mailbox: { address: string }) {
  const local = mailbox.address.split("@")[0] ?? mailbox.address;
  return local.charAt(0).toUpperCase() + local.slice(1);
}

/** A mailbox that isn't syncing normally, in words; null while it is. */
export const MAILBOX_STATUS: Record<
  Mailbox["status"],
  { label: string; intent: "secondary" | "danger" } | null
> = {
  active: null,
  pending: { label: "Connecting", intent: "secondary" },
  error: { label: "Not syncing", intent: "danger" },
  disabled: { label: "Turned off", intent: "secondary" },
};

function MailboxStatusBadge({ mailbox }: { mailbox: Pick<Mailbox, "status"> }) {
  const status = MAILBOX_STATUS[mailbox.status];
  return status ? <Badge intent={status.intent}>{status.label}</Badge> : null;
}

const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;

type AccessList = NonNullable<ReturnType<typeof useMailboxMembers>["data"]>["members"];
const SAMPLE_ADDRESSES = ["you@example.com", "hello@example.com", "billing@example.com"];
const SAMPLE_ORG_MAILBOXES = SAMPLE_ADDRESSES.map((address, i) => ({
  id: `sample-${i}`,
  address,
  kind: "shared",
  provider: "purelymail",
  status: "active",
  createdAt: "",
  syncedAt: null,
  people: 2,
  owner: null,
  orphaned: false,
})) as OrgMailbox[];
const SAMPLE_PEOPLE = ["Sample person", "Another person", "Third person"].map((name, i) => ({
  id: `sample-${i}`,
  name,
  email: `person${i}@example.com`,
}));
const SAMPLE_ACCESS = SAMPLE_PEOPLE.map((p) => ({
  memberId: p.id,
  name: p.name,
  email: p.email,
  image: null,
})) as unknown as AccessList;

function useOwnMailboxes() {
  const { member } = useMember();
  const mailboxes = useMailboxes();
  return mailboxes.data?.filter((mailbox) => mailbox.orgId === member.orgId);
}

/**
 * Domains a new mailbox can go on: verified here, and accepted by the provider. Not a domain
 * whose mail stays at Google: its accounts connect from Google instead.
 */
export function useMailboxDomains() {
  const onboarding = useOnboarding();
  return onboarding.data?.domains.filter(
    (domain) =>
      domain.status === "verified" &&
      domain.provider !== "gmail" &&
      domain.provider !== "microsoft" &&
      domain.provider !== "icloud" &&
      (domain.provider === "imap" || domain.added),
  );
}

/** Personal & connected inboxes for the active workspace. */
export function InboxesPage() {
  return (
    <SettingsSections>
      <InboxesSection />
    </SettingsSections>
  );
}

/** Shared mailboxes for the active workspace. */
export function SharedMailboxesPage() {
  return (
    <SettingsSections>
      <SharedMailboxesSection />
    </SettingsSections>
  );
}

interface SharedRow {
  id: string;
  address: string;
  status: Mailbox["status"];
  people?: number;
}

function SharedMailboxesSection() {
  const { member } = useMember();
  const canManage = isManager(member.role);
  const all = useWorkspaceMailboxes(canManage);
  const mine = useOwnMailboxes();
  const domains = useMailboxDomains();
  const remove = useRemoveInbox();
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SharedRow | null>(null);
  const [adding, setAdding] = useState(false);
  const shared: SharedRow[] | undefined = canManage
    ? all.data?.inboxes.filter((mailbox) => mailbox.kind === "shared")
    : mine?.filter((mailbox) => mailbox.kind === "shared");
  const open = shared?.find((mailbox) => mailbox.id === openId);
  const canAdd = canManage && !!domains && domains.length > 0;

  return (
    <SettingsSection
      title="Shared"
      info="Each is seen by the people on it; read state stays per person."
    >
      <Skeleton
        id="settings-shared-mailboxes"
        data={shared}
        sample={SAMPLE_ORG_MAILBOXES}
        label="Loading shared mailboxes"
      >
        {(list) =>
          list.length === 0 ? (
            <SettingsEmptyState
              title="No shared mailboxes"
              description={canManage ? undefined : "An owner or admin can add you to one."}
              action={
                canAdd && (
                  <Button size="sm" intent="outline" onPress={() => setAdding(true)}>
                    <IconPlus data-slot="icon" />
                    Add a shared mailbox
                  </Button>
                )
              }
            />
          ) : (
            <SettingsGroup>
              {canAdd && (
                <SettingsAddRow label="Add a shared mailbox" onPress={() => setAdding(true)} />
              )}
              {list.map((mailbox) => (
                <SharedMailboxRow
                  key={mailbox.id}
                  mailbox={mailbox}
                  canManage={canManage}
                  onOpen={() => setOpenId(mailbox.id)}
                  onDelete={() => setDeleting(mailbox)}
                />
              ))}
            </SettingsGroup>
          )
        }
      </Skeleton>
      {open && (
        <MailboxAccessDialog mailbox={open} canManage={canManage} onClose={() => setOpenId(null)} />
      )}
      {adding && domains && <NewMailboxDialog domains={domains} onClose={() => setAdding(false)} />}
      <SettingsConfirmDialog
        isOpen={deleting !== null}
        onOpenChange={(isOpen) => !isOpen && setDeleting(null)}
        title={`Delete ${deleting?.address ?? "inbox"}?`}
        description="Wok stops syncing it and removes its threads from Wok. Your mail stays with your mail host."
        action="Delete inbox"
        saving={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => setDeleting(null),
            onError: (error) =>
              appToast.error("Couldn't delete inbox", { description: error.message }),
          })
        }
      />
    </SettingsSection>
  );
}

function SharedMailboxRow({
  mailbox,
  canManage,
  onOpen,
  onDelete,
}: {
  mailbox: SharedRow;
  canManage: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const counted = useMailboxMembers(mailbox.id, mailbox.people === undefined);
  const count = mailbox.people ?? counted.data?.members.length;
  return (
    <SettingsRow
      icon={IconMailbox}
      label={mailboxName(mailbox)}
      badge={<MailboxStatusBadge mailbox={mailbox} />}
      description={count !== undefined ? `${mailbox.address} · ${people(count)}` : mailbox.address}
      control={
        <SettingsRowMenu
          label={`Actions for ${mailbox.address}`}
          items={[
            {
              icon: IconUsers,
              label: canManage ? "Manage access" : "Who can see it",
              onAction: onOpen,
            },
            ...(canManage
              ? [
                  {
                    icon: IconTrash,
                    label: "Delete inbox",
                    danger: true,
                    onAction: onDelete,
                  },
                ]
              : []),
          ]}
        />
      }
    />
  );
}

type AccessDialog = { kind: "add" } | { kind: "remove"; memberId: string; name: string };

function MailboxAccessDialog(props: {
  mailbox: SharedRow;
  canManage: boolean;
  onClose: () => void;
}) {
  const { mailbox, canManage } = props;
  const access = useMailboxMembers(mailbox.id);
  const members = useMembers();
  const remove = useRemoveMailboxMember();
  const [dialog, setDialog] = useState<AccessDialog | null>(null);
  const close = () => setDialog(null);
  const granted = new Set(access.data?.members.map((person) => person.memberId));
  const addable = (members.data?.members ?? [])
    .filter((person) => !granted.has(person.id))
    .map((person) => ({ id: person.id, name: person.user.name || person.user.email }));

  return (
    <SettingsListDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title={`Who can see ${mailboxName(mailbox)}`}
      description={mailbox.address}
    >
      <Skeleton
        id={`settings-access-${mailbox.id}`}
        data={access.data?.members}
        sample={SAMPLE_ACCESS}
        label="Loading access"
      >
        {(list) =>
          list.length === 0 ? (
            <SettingsEmptyState
              title="Nobody yet"
              action={
                canManage &&
                addable.length > 0 && (
                  <Button size="sm" intent="outline" onPress={() => setDialog({ kind: "add" })}>
                    <IconPlus data-slot="icon" />
                    Add a person
                  </Button>
                )
              }
            />
          ) : (
            <SettingsGroup>
              {canManage && addable.length > 0 && (
                <SettingsAddRow label="Add a person" onPress={() => setDialog({ kind: "add" })} />
              )}
              {list.map((person) => {
                const name = person.name || person.email;
                return (
                  <SettingsRow
                    key={person.memberId}
                    avatar={<PersonAvatar name={name} image={person.image} />}
                    label={name}
                    description={person.name ? person.email : undefined}
                    control={
                      canManage && (
                        <SettingsRowMenu
                          label={`Actions for ${name}`}
                          items={[
                            {
                              icon: IconUserMinus,
                              label: "Remove access",
                              danger: true,
                              onAction: () =>
                                setDialog({ kind: "remove", memberId: person.memberId, name }),
                            },
                          ]}
                        />
                      )
                    }
                  />
                );
              })}
            </SettingsGroup>
          )
        }
      </Skeleton>
      {dialog?.kind === "add" && (
        <AddAccessDialog mailbox={mailbox} people={addable} onClose={close} />
      )}
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "remove"}
        onOpenChange={(open) => !open && close()}
        title="Remove access?"
        description={`${dialog?.kind === "remove" ? dialog.name : "They"} will no longer see ${mailbox.address} or its threads.`}
        action="Remove"
        saving={remove.isPending}
        onConfirm={() =>
          dialog?.kind === "remove" &&
          remove.mutate(
            { mailboxId: mailbox.id, memberId: dialog.memberId },
            {
              onSuccess: close,
              onError: () => appToast.error(`Access for ${dialog.name} could not be removed.`),
            },
          )
        }
      />
    </SettingsListDialog>
  );
}

function AddAccessDialog(props: {
  mailbox: SharedRow;
  people: { id: string; name: string }[];
  onClose: () => void;
}) {
  const add = useAddMailboxMember();
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <SettingsFormDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title={`Add to ${mailboxName(props.mailbox)}`}
      description="They see its threads in their inbox from now on."
      action="Add"
      disabled={!picked}
      saving={add.isPending}
      onSubmit={() =>
        picked &&
        add.mutate(
          { mailboxId: props.mailbox.id, memberId: picked },
          {
            onSuccess: props.onClose,
            onError: () => appToast.error("Access could not be given."),
          },
        )
      }
    >
      <PersonSelect people={props.people} value={picked} onChange={setPicked} />
    </SettingsFormDialog>
  );
}

export function PersonSelect(props: {
  people: { id: string; name: string }[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  return (
    <Select
      placeholder="Choose a person"
      value={props.value}
      onChange={(next) => props.onChange(next === null ? null : String(next))}
    >
      <Label>Person</Label>
      <SelectTrigger />
      <SelectContent items={props.people}>
        {(person) => (
          <SelectItem id={person.id} textValue={person.name}>
            {person.name}
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}
