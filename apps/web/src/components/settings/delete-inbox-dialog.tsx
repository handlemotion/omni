import { appToast } from "@/components/ui/toast";
import { useDisconnectGoogle } from "@/hooks/use-google-connection";
import { useDisconnectIcloud } from "@/hooks/use-icloud-connection";
import { useDisconnectMicrosoft } from "@/hooks/use-microsoft-connection";
import { useRemoveInbox } from "@/hooks/use-workspace-admin.ts";
import { SettingsConfirmDialog } from "./kit/settings-stacked-dialog";

export type DeletingInbox = {
  mailboxId: string;
  address: string;
  kind: "google" | "microsoft" | "icloud" | "hosted";
};

const PROVIDER_NAME: Partial<Record<DeletingInbox["kind"], string>> = {
  google: "Gmail",
  microsoft: "Outlook",
  icloud: "iCloud",
};

export function DeleteInboxDialog({
  deleting,
  onClose,
}: {
  deleting: DeletingInbox | null;
  onClose: () => void;
}) {
  const disconnectGoogle = useDisconnectGoogle();
  const disconnectMicrosoft = useDisconnectMicrosoft();
  const disconnectIcloud = useDisconnectIcloud();
  const removeInbox = useRemoveInbox();
  const providerName = deleting ? PROVIDER_NAME[deleting.kind] : undefined;
  const isConnected = providerName !== undefined;
  const confirm = () => {
    if (!deleting) return;
    const done = {
      onSuccess: onClose,
      onError: (error: Error) =>
        appToast.error(isConnected ? "Couldn't turn it off" : "Couldn't delete inbox", {
          description: error.message,
        }),
    };
    if (deleting.kind === "google") disconnectGoogle.mutate(deleting.mailboxId, done);
    else if (deleting.kind === "microsoft") disconnectMicrosoft.mutate(deleting.mailboxId, done);
    else if (deleting.kind === "icloud") disconnectIcloud.mutate(deleting.mailboxId, done);
    else removeInbox.mutate(deleting.mailboxId, done);
  };
  const saving =
    deleting?.kind === "google"
      ? disconnectGoogle.isPending
      : deleting?.kind === "microsoft"
        ? disconnectMicrosoft.isPending
        : deleting?.kind === "icloud"
          ? disconnectIcloud.isPending
          : removeInbox.isPending;
  return (
    <SettingsConfirmDialog
      isOpen={deleting !== null}
      onOpenChange={(open) => !open && onClose()}
      title={isConnected ? "Turn off this inbox?" : `Delete ${deleting?.address ?? "inbox"}?`}
      description={
        providerName && deleting
          ? `Wok stops syncing ${deleting.address} and its threads leave Wok. Your mail stays in ${providerName}.`
          : `Wok stops syncing ${deleting?.address ?? "it"} and removes its threads from Wok. Your mail stays with your mail host.`
      }
      action={isConnected ? "Turn off" : "Delete inbox"}
      saving={saving}
      onConfirm={confirm}
    />
  );
}
