import {
  IconPlus,
  IconKey,
  IconLaptop,
  IconPencil,
  IconSmartphone,
  IconTablet,
  IconTrash,
} from "@/components/icons/central";
import { Fragment, useEffect, useState } from "react";
import { Skeleton } from "skullet/react";
import { IconCircleDashed } from "@/components/icons/sidebar";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Keyboard } from "@/components/ui/keyboard";
import { appToast } from "@/components/ui/toast";
import {
  useAddPasskey,
  useDeletePasskey,
  usePasskeys,
  useRenamePasskey,
} from "@/hooks/use-organization.ts";
import {
  useCurrentSession,
  useDeviceSessions,
  useMember,
  useRevokeDeviceSession,
  useRevokeOtherSessions,
  useRevokeSession,
  useSessions,
  useSignOut,
  useSwitchAccount,
  useUpdateName,
} from "@/hooks/use-session.ts";
import { keyLabel, SHORTCUT_IDS, SHORTCUTS, type ShortcutDefinition } from "@/lib/shortcuts.ts";
import { useRemoveProfilePicture, useUploadProfilePicture } from "@/hooks/use-pictures.ts";
import { SettingsAddRow } from "./kit/settings-add-row";
import { SettingsInputRow } from "./kit/settings-input-row";
import { SettingsSelectRow } from "./kit/settings-select-row";
import { setTheme, type ThemeChoice, useThemeChoice } from "@/lib/color-scheme.ts";
import { useSettingsPendingChanges } from "./kit/use-settings-pending-changes";
import { SettingsAvatarRow } from "./kit/settings-avatar-row";
import {
  SettingsEmptyState,
  SettingsGroup,
  SettingsSection,
  SettingsSections,
} from "./kit/settings-layout";
import { SettingsRow, settingsRowTextEndClassName, type SettingsRowIcon } from "./kit/settings-row";
import { SettingsRowMenu } from "./kit/settings-row-menu";
import { SettingsConfirmDialog, SettingsRenameDialog } from "./kit/settings-stacked-dialog";
import { DAY_YEAR } from "@/lib/dates.ts";
import { needsFreshSession } from "@/lib/session.ts";
import { ConfirmIdentityDialog } from "./confirm-identity-dialog";

const RELATIVE = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "5 minutes ago", "yesterday", "3 weeks ago": how long since a session was last used. */
export function ago(date: Date | string, now = Date.now()) {
  const seconds = (new Date(date).getTime() - now) / 1000;
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [
    ["minute", 60],
    ["hour", 3600],
    ["day", 86_400],
    ["week", 604_800],
    ["month", 2_629_800],
  ];
  if (seconds > -60) return "just now";
  let unit: Intl.RelativeTimeFormatUnit = "minute";
  let size = 60;
  for (const [next, length] of steps) if (-seconds >= length) [unit, size] = [next, length];
  return RELATIVE.format(Math.round(seconds / size), unit);
}

/** A person's 32px picture, or their initial on the accent disc. */
export function PersonAvatar(props: { name: string; image?: string | null }) {
  return (
    <Avatar
      size="md"
      src={props.image ?? null}
      initials={props.name.slice(0, 1).toUpperCase()}
      className="bg-accent text-foreground outline-0"
    />
  );
}

/**
 * A name edited in place: the field holds the saved value; changing it raises the page's
 * pending-changes toast (Save, Discard), never a button in the row (transitive's kit).
 */
export function NameInputRow(props: {
  id: string;
  label: string;
  saved: string;
  message: string;
  placeholder?: string;
  saving: boolean;
  onSave: (name: string) => void;
  /** Keeps the draft valid as it's typed (a handle: lowercase, dashes). */
  normalize?: (value: string) => string;
  /** What the draft saves as, and is compared as (a handle drops a trailing dash). */
  finalize?: (value: string) => string;
}) {
  const [draft, setDraft] = useState(props.saved);
  const next = (props.finalize ?? ((value: string) => value))(draft.trim());
  useEffect(() => setDraft(props.saved), [props.saved]);
  useSettingsPendingChanges({
    dirty: next !== "" && next !== props.saved,
    message: props.message,
    saving: props.saving,
    onDiscard: () => setDraft(props.saved),
    onSave: () => props.onSave(next),
  });
  return (
    <SettingsInputRow
      id={props.id}
      label={props.label}
      value={draft}
      placeholder={props.placeholder}
      maxLength={120}
      autoComplete="off"
      onChange={(event) =>
        setDraft(
          props.normalize ? props.normalize(event.currentTarget.value) : event.currentTarget.value,
        )
      }
    />
  );
}

const THEMES = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const satisfies readonly { value: ThemeChoice; label: string }[];

function ThemeRow() {
  return (
    <SettingsSelectRow
      id="settings-theme"
      label="Theme"
      options={THEMES}
      value={useThemeChoice()}
      onValueChange={setTheme}
    />
  );
}

export function ProfilePage() {
  const { user } = useMember();
  const signOut = useSignOut();
  const sessions = useDeviceSessions();
  const switchAccount = useSwitchAccount();
  const revoke = useRevokeDeviceSession();
  const rename = useUpdateName();
  const uploadPicture = useUploadProfilePicture();
  const removePicture = useRemoveProfilePicture();
  const name = user.name || user.email;
  const others = sessions.data?.filter((entry) => entry.user.id !== user.id);

  return (
    <SettingsSections>
      <SettingsSection title="Identity">
        <SettingsGroup>
          <SettingsAvatarRow
            label="Picture"
            description="PNG, JPEG, WebP or GIF, up to 2 MB"
            avatar={<PersonAvatar name={name} image={user.image} />}
            hasImage={!!user.image}
            busy={uploadPicture.isPending || removePicture.isPending}
            onUpload={(file) =>
              uploadPicture.mutate(file, {
                onError: (error) => appToast.error(error.message || "That picture didn't upload."),
              })
            }
            onRemove={() =>
              removePicture.mutate(undefined, {
                onError: () => appToast.error("Your picture could not be removed."),
              })
            }
          />
          <NameInputRow
            id="settings-your-name"
            label="Name"
            saved={user.name ?? ""}
            placeholder="Your name"
            message="Name changed"
            saving={rename.isPending}
            onSave={(next) =>
              rename.mutate(next, {
                onError: () => appToast.error("Your name could not be changed."),
              })
            }
          />
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection title="Appearance">
        <SettingsGroup>
          <ThemeRow />
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection
        title="Accounts on this browser"
        info="Sign in to another account from the sign-in page to switch between them here."
      >
        <Skeleton id="settings-accounts" data={others} sample={[]} label="Loading accounts">
          {(accounts) => (
            <SettingsGroup>
              <SettingsRow
                avatar={<PersonAvatar name={name} image={user.image} />}
                label={name}
                hint="current"
                description={user.name ? user.email : undefined}
                control={
                  <Button
                    intent="danger"
                    isPending={signOut.isPending}
                    onPress={() => signOut.mutate()}
                  >
                    Log out
                  </Button>
                }
              />
              {accounts.map(({ user: other, session }) => (
                <SettingsRow
                  key={session.token}
                  avatar={<PersonAvatar name={other.name || other.email} image={other.image} />}
                  label={other.name || other.email}
                  description={other.name ? other.email : undefined}
                  control={
                    <>
                      <Button
                        intent="outline"
                        isPending={
                          switchAccount.isPending && switchAccount.variables === session.token
                        }
                        onPress={() => switchAccount.mutate(session.token)}
                      >
                        Switch
                      </Button>
                      <SettingsRowMenu
                        label={`Actions for ${other.email}`}
                        items={[
                          {
                            icon: IconCircleDashed,
                            label: "Log out of this account",
                            onAction: () => revoke.mutate(session.token),
                          },
                        ]}
                      />
                    </>
                  }
                />
              ))}
            </SettingsGroup>
          )}
        </Skeleton>
      </SettingsSection>
    </SettingsSections>
  );
}

function devicePasskeyName() {
  const agent = navigator.userAgent;
  if (/iPhone/.test(agent)) return "Passkey on iPhone";
  if (/iPad/.test(agent)) return "Passkey on iPad";
  if (/Android/.test(agent)) return "Passkey on Android";
  if (/Mac OS X|Macintosh/.test(agent)) return "Passkey on Mac";
  if (/Windows/.test(agent)) return "Passkey on Windows";
  if (/CrOS/.test(agent)) return "Passkey on ChromeOS";
  if (/Linux/.test(agent)) return "Passkey on Linux";
  return "Passkey";
}

const describeDevice: (agent: string | null | undefined) => {
  name: string;
  icon: SettingsRowIcon;
} = (agent) => {
  const ua = agent ?? "";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /CrOS/.test(ua)
          ? "ChromeOS"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /Windows/.test(ua)
              ? "Windows"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Version\/.*Safari\//.test(ua)
            ? "Safari"
            : null;
  const icon =
    os === "iPhone" || (os === "Android" && /Mobile/.test(ua))
      ? IconSmartphone
      : os === "iPad" || os === "Android"
        ? IconTablet
        : IconLaptop;
  const name =
    browser && os
      ? `${browser} on ${os}`
      : (browser ?? (os ? `Browser on ${os}` : "Unknown device"));
  return { name, icon };
};

type SecurityDialog =
  | { kind: "rename-passkey"; id: string; name: string }
  | { kind: "remove-passkey"; id: string; name: string }
  | { kind: "sign-out-device"; token: string; name: string }
  | { kind: "sign-out-others" }
  | { kind: "confirm-identity"; next?: "add-passkey" };

const SAMPLE_DEVICES = [
  {
    id: "sample-current",
    token: "sample-current",
    userId: "",
    userAgent: "",
    ipAddress: "0.0.0.0",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    expiresAt: new Date(0),
  },
  {
    id: "sample-other",
    token: "sample-other",
    userId: "",
    userAgent: "",
    ipAddress: "0.0.0.0",
    createdAt: new Date(0),
    updatedAt: new Date(0),
    expiresAt: new Date(0),
  },
];

export function SecurityPage() {
  const session = useCurrentSession();
  const passkeys = usePasskeys();
  const addPasskey = useAddPasskey();
  const renamePasskey = useRenamePasskey();
  const deletePasskey = useDeletePasskey();
  const sessions = useSessions();
  const revokeSession = useRevokeSession();
  const revokeOthers = useRevokeOtherSessions();
  const [dialog, setDialog] = useState<SecurityDialog | null>(null);
  const close = () => setDialog(null);
  const staleSession = needsFreshSession(sessions.error);
  const otherDevices = sessions.data?.filter((entry) => entry.token !== session.token) ?? [];
  const addOne = () =>
    addPasskey.mutate(devicePasskeyName(), {
      onError: (error) =>
        needsFreshSession(error)
          ? setDialog({ kind: "confirm-identity", next: "add-passkey" })
          : appToast.error(error.message || "No passkey was added."),
    });

  return (
    <SettingsSections>
      <SettingsSection
        title="Passkeys"
        info="Sign in with your fingerprint, face or a security key instead of an emailed link."
      >
        <Skeleton id="settings-passkeys" data={passkeys.data} sample={[]} label="Loading passkeys">
          {(list) =>
            list.length === 0 ? (
              <SettingsEmptyState
                title="No passkeys yet"
                action={
                  <Button
                    size="sm"
                    intent="outline"
                    isPending={addPasskey.isPending}
                    onPress={addOne}
                  >
                    <IconPlus data-slot="icon" />
                    Add a passkey
                  </Button>
                }
              />
            ) : (
              <SettingsGroup>
                {list.map((passkey) => {
                  const name = passkey.name || "Passkey";
                  return (
                    <SettingsRow
                      key={passkey.id}
                      icon={IconKey}
                      label={name}
                      hint={passkey.backedUp ? "synced" : "this device only"}
                      description={`Added ${DAY_YEAR.format(new Date(passkey.createdAt))}`}
                      control={
                        <SettingsRowMenu
                          label={`Actions for ${name}`}
                          items={[
                            {
                              icon: IconPencil,
                              label: "Rename",
                              onAction: () =>
                                setDialog({ kind: "rename-passkey", id: passkey.id, name }),
                            },
                            {
                              icon: IconTrash,
                              label: "Remove passkey",
                              danger: true,
                              onAction: () =>
                                setDialog({ kind: "remove-passkey", id: passkey.id, name }),
                            },
                          ]}
                        />
                      }
                    />
                  );
                })}
                <SettingsAddRow
                  label="Add a passkey"
                  loading={addPasskey.isPending}
                  onPress={addOne}
                />
              </SettingsGroup>
            )
          }
        </Skeleton>
      </SettingsSection>

      <SettingsSection
        title="Devices"
        info="Everywhere you are signed in. Sign out of one you don't recognize."
        actions={
          otherDevices.length > 1 && (
            <Button intent="outline" onPress={() => setDialog({ kind: "sign-out-others" })}>
              Sign out of all others
            </Button>
          )
        }
      >
        <Skeleton
          id="settings-devices"
          data={sessions.isError ? [] : sessions.data}
          sample={SAMPLE_DEVICES}
          label="Loading devices"
        >
          {(list) =>
            staleSession ? (
              <SettingsEmptyState
                title="Confirm it's you to see your devices"
                action={
                  <Button
                    size="sm"
                    intent="outline"
                    onPress={() => setDialog({ kind: "confirm-identity" })}
                  >
                    Send a code
                  </Button>
                }
              />
            ) : list.length === 0 ? (
              <SettingsEmptyState title="No devices" />
            ) : (
              <SettingsGroup>
                {list.map((entry) => {
                  const current = entry.token === session.token;
                  const device = describeDevice(current ? navigator.userAgent : entry.userAgent);
                  const seen = current ? "Active now" : `Last active ${ago(entry.updatedAt)}`;
                  return (
                    <SettingsRow
                      key={entry.id}
                      icon={device.icon}
                      label={device.name}
                      hint={current ? "this device" : undefined}
                      description={entry.ipAddress ? `${seen} · ${entry.ipAddress}` : seen}
                      className={current ? settingsRowTextEndClassName : undefined}
                      control={
                        !current && (
                          <SettingsRowMenu
                            label={`Actions for ${device.name}`}
                            items={[
                              {
                                icon: IconCircleDashed,
                                label: "Sign out",
                                danger: true,
                                onAction: () =>
                                  setDialog({
                                    kind: "sign-out-device",
                                    token: entry.token,
                                    name: device.name,
                                  }),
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
      </SettingsSection>

      {dialog?.kind === "confirm-identity" && (
        <ConfirmIdentityDialog
          onClose={close}
          onConfirmed={() => {
            close();
            if (dialog.next === "add-passkey") addOne();
          }}
        />
      )}
      {dialog?.kind === "rename-passkey" && (
        <SettingsRenameDialog
          key={dialog.id}
          title="Rename passkey"
          label="Name"
          name={dialog.name}
          maxLength={60}
          saving={renamePasskey.isPending}
          onClose={close}
          onSave={(name) =>
            renamePasskey.mutate(
              { id: dialog.id, name },
              {
                onSuccess: close,
                onError: () => appToast.error("The passkey could not be renamed."),
              },
            )
          }
        />
      )}
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "remove-passkey"}
        onOpenChange={(open) => !open && close()}
        title="Remove passkey?"
        description={`${dialog?.kind === "remove-passkey" ? dialog.name : "This passkey"} will no longer sign you in. You can still sign in with an emailed link.`}
        action="Remove"
        saving={deletePasskey.isPending}
        onConfirm={() =>
          dialog?.kind === "remove-passkey" &&
          deletePasskey.mutate(dialog.id, {
            onSuccess: close,
            onError: () => appToast.error("The passkey could not be removed."),
          })
        }
      />
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "sign-out-device"}
        onOpenChange={(open) => !open && close()}
        title="Sign out of this device?"
        description={`${dialog?.kind === "sign-out-device" ? dialog.name : "That device"} will need to sign in again to open Wok.`}
        action="Sign out"
        saving={revokeSession.isPending}
        onConfirm={() =>
          dialog?.kind === "sign-out-device" &&
          revokeSession.mutate(dialog.token, {
            onSuccess: close,
            onError: () => appToast.error("That device could not be signed out."),
          })
        }
      />
      <SettingsConfirmDialog
        isOpen={dialog?.kind === "sign-out-others"}
        onOpenChange={(open) => !open && close()}
        title="Sign out of all other devices?"
        description={`${otherDevices.length} devices will need to sign in again. This one stays signed in.`}
        action="Sign out"
        saving={revokeOthers.isPending}
        onConfirm={() =>
          revokeOthers.mutate(undefined, {
            onSuccess: close,
            onError: () => appToast.error("The other devices could not be signed out."),
          })
        }
      />
    </SettingsSections>
  );
}

const SHORTCUT_GROUPS = [
  "Threads",
  "Go to",
  "General",
] as const satisfies readonly ShortcutDefinition["group"][];

export function ShortcutsPage() {
  return (
    <SettingsSections>
      {SHORTCUT_GROUPS.map((group) => (
        <SettingsSection key={group} title={group}>
          <SettingsGroup>
            {SHORTCUT_IDS.filter((id) => SHORTCUTS[id].group === group).map((id) => (
              <SettingsRow
                key={id}
                className={`min-h-11 ${settingsRowTextEndClassName}`}
                label={SHORTCUTS[id].label}
                control={<ShortcutKeys keys={SHORTCUTS[id].keys} />}
              />
            ))}
          </SettingsGroup>
        </SettingsSection>
      ))}
    </SettingsSections>
  );
}

function ShortcutKeys({ keys }: { keys: ShortcutDefinition["keys"] }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-subtle-foreground">
      {keys.map((sequence, i) => (
        <Fragment key={sequence.join(" ")}>
          {i > 0 && <span>or</span>}
          {sequence.map((key, j) => (
            <Fragment key={key}>
              {j > 0 && <span>then</span>}
              <span className="flex gap-0.5">
                {keyLabel(key).map((part) => (
                  <Keyboard key={part} className="text-foreground">
                    {part}
                  </Keyboard>
                ))}
              </span>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </span>
  );
}
