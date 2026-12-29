import { AppleLight, Google, MicrosoftOutlook } from "@ridemountainpig/svgl-react";
import { useEffect, useRef, useState } from "react";
import { Skeleton } from "skullet/react";
import {
  IconArrowRotateClockwise,
  IconInbox,
  IconSignature,
  IconTag,
  IconTrash,
} from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { appToast } from "@/components/ui/toast";
import { useMailboxes } from "@/hooks/use-mail.ts";
import { useLabelMailbox, useSenderName, useYourMailboxes } from "@/hooks/use-mailbox-identity.ts";
import { useOnboarding } from "@/hooks/use-onboarding.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useSignInEmails } from "@/hooks/use-sign-in-emails.ts";
import {
  useConnectGoogle,
  useGoogleAccounts,
  useGoogleReturn,
} from "@/hooks/use-google-connection";
import { useIcloudAccounts } from "@/hooks/use-icloud-connection";
import {
  useConnectMicrosoft,
  useMicrosoftAccounts,
  useMicrosoftReturn,
} from "@/hooks/use-microsoft-connection";
import { googleErrorText } from "@/lib/google-connection";
import { microsoftErrorText } from "@/lib/microsoft-connection";
import { ConnectIcloudDialog } from "./connect-icloud-dialog";
import { DeleteInboxDialog, type DeletingInbox } from "./delete-inbox-dialog";
import { SettingsAddRow } from "./kit/settings-add-row";
import { SettingsGroup, SettingsSection } from "./kit/settings-layout";
import { SettingsRow } from "./kit/settings-row";
import { SettingsRowMenu } from "./kit/settings-row-menu";
import { SettingsRenameDialog } from "./kit/settings-stacked-dialog";
import { SettingsToggleRow } from "./kit/settings-toggle-row";
import { useOwnInboxCreation } from "./new-mailbox-dialog";
import { isManager } from "./workspace-pages";

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
const OUTLOOK_DOMAINS = new Set(["outlook.com", "hotmail.com", "live.com", "msn.com"]);
const ICLOUD_DOMAINS = new Set(["icloud.com", "me.com", "mac.com"]);

const STATUS: Record<string, string> = {
  pending: "Starting to sync",
  active: "Syncing",
  error: "Can't sign in",
  disabled: "Paused",
};

/** An inbox you have, or a Google, Outlook or iCloud address that could be one. */
export interface InboxRow {
  address: string;
  kind: "google" | "microsoft" | "icloud" | "hosted";
  /** Set once it syncs; a Google, Outlook or iCloud address without one is off. */
  mailboxId?: string;
  status?: string;
}

const domainOf = (address: string) => address.split("@")[1]?.toLowerCase() ?? "";

/** Workspace domains whose mail stays at Google, so their addresses are Google accounts. */
export function useGoogleDomains() {
  const onboarding = useOnboarding();
  return new Set(
    onboarding.data?.domains
      .filter((d) => d.provider === "gmail")
      .map((d) => d.domain.toLowerCase()),
  );
}

/** Workspace domains whose mail stays at Microsoft 365, so their addresses are Outlook accounts. */
export function useMicrosoftDomains() {
  const onboarding = useOnboarding();
  return new Set(
    onboarding.data?.domains
      .filter((d) => d.provider === "microsoft")
      .map((d) => d.domain.toLowerCase()),
  );
}

/** Workspace domains whose mail stays at iCloud+, so their addresses are iCloud accounts. */
export function useIcloudDomains() {
  const onboarding = useOnboarding();
  return new Set(
    onboarding.data?.domains
      .filter((d) => d.provider === "icloud")
      .map((d) => d.domain.toLowerCase()),
  );
}

export const isGoogleAddress = (address: string, googleDomains: Set<string>) =>
  GMAIL_DOMAINS.has(domainOf(address)) || googleDomains.has(domainOf(address));

export const isMicrosoftAddress = (address: string, microsoftDomains: Set<string>) =>
  OUTLOOK_DOMAINS.has(domainOf(address)) || microsoftDomains.has(domainOf(address));

export const isIcloudAddress = (address: string, icloudDomains: Set<string>) =>
  ICLOUD_DOMAINS.has(domainOf(address)) || icloudDomains.has(domainOf(address));

/**
 * Connected Google, Outlook and iCloud inboxes, then your sign-in addresses at those providers
 * as inboxes switched off, then inboxes Wok hosts for you here.
 */
export function inboxRows(input: {
  google: { mailboxId: string; address: string; status: string }[];
  microsoft?: { mailboxId: string; address: string; status: string }[];
  icloud?: { mailboxId: string; address: string; status: string }[];
  signIn: string[];
  googleDomains: Set<string>;
  microsoftDomains?: Set<string>;
  icloudDomains?: Set<string>;
  googleReady?: boolean;
  microsoftReady?: boolean;
  icloudReady?: boolean;
  hosted: { id: string; address: string; status: string }[];
}) {
  const rows: InboxRow[] = [
    ...input.google.map((g) => ({ ...g, kind: "google" as const })),
    ...(input.microsoft ?? []).map((m) => ({ ...m, kind: "microsoft" as const })),
    ...(input.icloud ?? []).map((i) => ({ ...i, kind: "icloud" as const })),
  ];
  const seen = new Set(rows.map((row) => row.address.toLowerCase()));
  const googleReady = input.googleReady ?? true;
  const microsoftReady = input.microsoftReady ?? false;
  const icloudReady = input.icloudReady ?? true;
  const microsoftDomains = input.microsoftDomains ?? new Set<string>();
  const icloudDomains = input.icloudDomains ?? new Set<string>();
  for (const address of input.signIn) {
    if (seen.has(address.toLowerCase())) continue;
    if (googleReady && isGoogleAddress(address, input.googleDomains)) {
      seen.add(address.toLowerCase());
      rows.push({ address, kind: "google" });
    } else if (microsoftReady && isMicrosoftAddress(address, microsoftDomains)) {
      seen.add(address.toLowerCase());
      rows.push({ address, kind: "microsoft" });
    } else if (icloudReady && isIcloudAddress(address, icloudDomains)) {
      seen.add(address.toLowerCase());
      rows.push({ address, kind: "icloud" });
    }
  }
  for (const box of input.hosted) {
    if (seen.has(box.address.toLowerCase())) continue;
    rows.push({ address: box.address, kind: "hosted", mailboxId: box.id, status: box.status });
  }
  return rows;
}

function useOAuthReturnToasts() {
  const google = useGoogleReturn();
  const microsoft = useMicrosoftReturn();
  const said = useRef(false);
  useEffect(() => {
    if (said.current) return;
    if (google) {
      said.current = true;
      if (google.kind === "connected") appToast.success("Inbox turned on");
      else
        appToast.error("Couldn't connect Google", { description: googleErrorText(google.reason) });
    } else if (microsoft) {
      said.current = true;
      if (microsoft.kind === "connected") appToast.success("Inbox turned on");
      else
        appToast.error("Couldn't connect Outlook", {
          description: microsoftErrorText(microsoft.reason),
        });
    }
  }, [google, microsoft]);
}

function useInboxRows() {
  const { member } = useMember();
  const google = useGoogleAccounts();
  const microsoft = useMicrosoftAccounts();
  const icloud = useIcloudAccounts();
  const emails = useSignInEmails();
  const mailboxes = useMailboxes();
  const googleDomains = useGoogleDomains();
  const microsoftDomains = useMicrosoftDomains();
  const icloudDomains = useIcloudDomains();
  const googleReady = google.data?.available !== false;
  const microsoftReady = microsoft.data?.available === true;
  const icloudReady = icloud.data?.available ?? true;
  const connected = new Set([
    ...(google.data?.accounts.map((a) => a.mailboxId) ?? []),
    ...(microsoft.data?.accounts.map((a) => a.mailboxId) ?? []),
    ...(icloud.data?.accounts.map((a) => a.mailboxId) ?? []),
  ]);
  const owned = new Set([
    ...connected,
    ...(mailboxes.data ?? []).filter((m) => m.role === "owner").map((m) => m.id),
  ]);
  const rows =
    google.data && emails.data && mailboxes.data
      ? inboxRows({
          google: google.data.accounts,
          microsoft: microsoft.data?.accounts ?? [],
          icloud: icloud.data?.accounts ?? [],
          signIn: emails.data.emails.filter((e) => e.verified).map((e) => e.email),
          googleDomains,
          microsoftDomains,
          icloudDomains,
          googleReady,
          microsoftReady,
          icloudReady,
          hosted: mailboxes.data.filter(
            (m) => m.orgId === member.orgId && m.kind === "personal" && !connected.has(m.id),
          ),
        })
      : null;
  return {
    rows,
    owned,
    googleReady,
    microsoftReady,
    icloudReady,
    canManage: isManager(member.role),
  };
}

export function InboxesSection() {
  useOAuthReturnToasts();
  const { rows, owned, googleReady, microsoftReady, icloudReady, canManage } = useInboxRows();
  const connectGoogle = useConnectGoogle("settings");
  const connectMicrosoft = useConnectMicrosoft("settings");
  const [icloudDialog, setIcloudDialog] = useState<{ initialEmail?: string } | null>(null);
  const own = useOwnInboxCreation();
  const [deleting, setDeleting] = useState<DeletingInbox | null>(null);
  const [labelling, setLabelling] = useState<{ mailboxId: string; label: string } | null>(null);
  const labelMailbox = useLabelMailbox();
  const [naming, setNaming] = useState<{ mailboxId: string; name: string } | null>(null);
  const senderName = useSenderName();
  const yours = new Map(useYourMailboxes().map((box) => [box.id, box]));
  const canCreate = own.domains.length > 0 && (own.personal || canManage);

  const saveLabel = (mailboxId: string, label: string | null) =>
    labelMailbox.mutate(
      { mailboxId, label },
      {
        onSuccess: () => setLabelling(null),
        onError: (error) =>
          appToast.error("Couldn't save the label", { description: error.message }),
      },
    );
  const saveSenderName = (mailboxId: string, name: string | null) =>
    senderName.mutate(
      { mailboxId, senderName: name },
      {
        onSuccess: () => setNaming(null),
        onError: (error) =>
          appToast.error("Couldn't save the sender name", { description: error.message }),
      },
    );

  return (
    <SettingsSection title="Personal">
      <Skeleton
        id="settings-account-inboxes"
        data={rows}
        sample={[{ address: "you@gmail.com", kind: "google" }] as InboxRow[]}
        label="Loading inboxes"
      >
        {(list) => (
          <SettingsGroup>
            {list.map((row) => {
              const info = row.mailboxId ? yours.get(row.mailboxId) : undefined;
              const onConnect = () => {
                if (row.kind === "icloud") setIcloudDialog({ initialEmail: row.address });
                else if (row.kind === "microsoft") connectMicrosoft.mutate(row.address);
                else connectGoogle.mutate(row.address);
              };
              const ready =
                row.kind === "icloud"
                  ? icloudReady
                  : row.kind === "microsoft"
                    ? microsoftReady
                    : googleReady;
              const reconnecting =
                row.kind === "microsoft"
                  ? connectMicrosoft.isPending && connectMicrosoft.variables === row.address
                  : row.kind === "google"
                    ? connectGoogle.isPending && connectGoogle.variables === row.address
                    : false;
              return (
                <InboxListRow
                  key={row.address}
                  row={row}
                  label={info?.label ?? null}
                  senderName={info?.senderName ?? null}
                  canManage={canManage}
                  owned={!!row.mailboxId && owned.has(row.mailboxId)}
                  providerReady={ready}
                  reconnecting={reconnecting}
                  onConnect={onConnect}
                  onEditLabel={(mailboxId, label) => setLabelling({ mailboxId, label })}
                  onClearLabel={(mailboxId) => saveLabel(mailboxId, null)}
                  onEditSenderName={(mailboxId, name) => setNaming({ mailboxId, name })}
                  onClearSenderName={(mailboxId) => saveSenderName(mailboxId, null)}
                  onDelete={setDeleting}
                />
              );
            })}
            {canCreate && <SettingsAddRow label="Create an inbox" onPress={own.open} />}
            {googleReady && (
              <SettingsAddRow
                label="Connect Google"
                loading={connectGoogle.isPending}
                onPress={() => connectGoogle.mutate(undefined)}
              />
            )}
            {microsoftReady && (
              <SettingsAddRow
                label="Connect Outlook"
                loading={connectMicrosoft.isPending}
                onPress={() => connectMicrosoft.mutate(undefined)}
              />
            )}
            {icloudReady && (
              <SettingsAddRow label="Connect iCloud" onPress={() => setIcloudDialog({})} />
            )}
          </SettingsGroup>
        )}
      </Skeleton>
      {own.dialog}
      {icloudDialog && (
        <ConnectIcloudDialog
          initialEmail={icloudDialog.initialEmail}
          onClose={() => setIcloudDialog(null)}
        />
      )}
      {labelling && (
        <SettingsRenameDialog
          title="Label this inbox"
          label="Label"
          maxLength={40}
          name={labelling.label}
          saving={labelMailbox.isPending}
          onClose={() => setLabelling(null)}
          onSave={(label) => saveLabel(labelling.mailboxId, label)}
        />
      )}
      {naming && (
        <SettingsRenameDialog
          title="Sender name"
          label="Name"
          maxLength={80}
          name={naming.name}
          saving={senderName.isPending}
          onClose={() => setNaming(null)}
          onSave={(name) => saveSenderName(naming.mailboxId, name)}
        />
      )}
      <DeleteInboxDialog deleting={deleting} onClose={() => setDeleting(null)} />
    </SettingsSection>
  );
}

function InboxListRow(props: {
  row: InboxRow;
  label: string | null;
  senderName: string | null;
  canManage: boolean;
  owned: boolean;
  providerReady: boolean;
  reconnecting: boolean;
  onConnect: () => void;
  onEditLabel: (mailboxId: string, label: string) => void;
  onClearLabel: (mailboxId: string) => void;
  onEditSenderName: (mailboxId: string, name: string) => void;
  onClearSenderName: (mailboxId: string) => void;
  onDelete: (target: DeletingInbox) => void;
}) {
  const { row, label } = props;
  const mailboxId = row.mailboxId;
  const isConnected = row.kind !== "hosted";
  const canDelete = isConnected || props.canManage;
  const menu =
    mailboxId && (props.owned || canDelete) ? (
      <LabelMenu
        address={row.address}
        owned={props.owned}
        label={label}
        onEdit={() => props.onEditLabel(mailboxId, label ?? "")}
        onClear={() => props.onClearLabel(mailboxId)}
        senderName={props.senderName}
        onSenderName={() => props.onEditSenderName(mailboxId, props.senderName ?? "")}
        onClearSenderName={() => props.onClearSenderName(mailboxId)}
        onReconnect={isConnected && row.status !== "error" ? props.onConnect : undefined}
        onDelete={
          canDelete
            ? () => props.onDelete({ mailboxId, address: row.address, kind: row.kind })
            : undefined
        }
      />
    ) : undefined;

  if (row.kind === "hosted") {
    return (
      <SettingsRow
        icon={IconInbox}
        label={row.address}
        hint={label ?? undefined}
        description={mailboxId ? STATUS[row.status ?? ""] : undefined}
        control={menu}
      />
    );
  }

  return (
    <SettingsToggleRow
      id={`inbox-${row.address}`}
      icon={PROVIDER_GLYPH[row.kind]}
      label={row.address}
      hint={label ?? undefined}
      description={mailboxId ? STATUS[row.status ?? ""] : undefined}
      checked={mailboxId !== undefined}
      disabled={!mailboxId && !props.providerReady}
      trailing={
        <>
          {row.status === "error" && (
            <Button
              size="sm"
              intent="outline"
              isPending={props.reconnecting}
              onPress={props.onConnect}
            >
              Reconnect
            </Button>
          )}
          {menu}
        </>
      }
      onCheckedChange={(on) => {
        if (on) props.onConnect();
        else if (mailboxId) props.onDelete({ mailboxId, address: row.address, kind: row.kind });
      }}
    />
  );
}

function LabelMenu(props: {
  address: string;
  owned: boolean;
  label: string | null;
  onEdit: () => void;
  onClear: () => void;
  senderName: string | null;
  onSenderName: () => void;
  onClearSenderName: () => void;
  onReconnect?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const identity = props.owned
    ? [
        {
          icon: IconTag,
          label: props.label ? "Rename label" : "Add a label",
          onAction: props.onEdit,
        },
        ...(props.label
          ? [{ icon: IconTrash, label: "Remove label", onAction: props.onClear }]
          : []),
        { icon: IconSignature, label: "Sender name", onAction: props.onSenderName },
        ...(props.senderName
          ? [{ icon: IconTrash, label: "Remove sender name", onAction: props.onClearSenderName }]
          : []),
        ...(props.onReconnect
          ? [{ icon: IconArrowRotateClockwise, label: "Reconnect", onAction: props.onReconnect }]
          : []),
      ]
    : [];
  return (
    <SettingsRowMenu
      label={`Inbox actions for ${props.address}`}
      items={[
        ...identity,
        ...(props.onDelete
          ? [{ icon: IconTrash, label: "Delete inbox", danger: true, onAction: props.onDelete }]
          : []),
      ]}
    />
  );
}

export function GoogleGlyph(props: { className?: string }) {
  return <Google aria-hidden className={props.className} />;
}

export function OutlookGlyph(props: { className?: string }) {
  return <MicrosoftOutlook aria-hidden className={props.className} />;
}

export function AppleGlyph(props: { className?: string }) {
  return <AppleLight aria-hidden fill="currentColor" className={props.className} />;
}

const PROVIDER_GLYPH = {
  google: GoogleGlyph,
  microsoft: OutlookGlyph,
  icloud: AppleGlyph,
} as const;
