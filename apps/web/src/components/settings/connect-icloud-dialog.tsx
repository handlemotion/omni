import { useState } from "react";
import { Label } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TextField } from "@/components/ui/text-field";
import { appToast } from "@/components/ui/toast";
import { useConnectIcloud } from "@/hooks/use-icloud-connection";
import { SettingsFormDialog } from "./kit/settings-stacked-dialog";

/**
 * Connects or reconnects an iCloud Mail inbox using an Apple Account email and an app-specific
 * password generated at account.apple.com.
 */
export function ConnectIcloudDialog(props: {
  /** Prefilled address when reconnecting or turning on a sign-in address. */
  initialEmail?: string;
  onClose: () => void;
}) {
  const connect = useConnectIcloud();
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [appPassword, setAppPassword] = useState("");
  const reconnecting = Boolean(props.initialEmail);
  const ready = /^\S+@\S+\.\S+$/.test(email.trim()) && appPassword.trim().length > 0;

  return (
    <SettingsFormDialog
      isOpen
      onOpenChange={(open) => !open && props.onClose()}
      title={reconnecting ? "Reconnect iCloud" : "Connect iCloud"}
      action="Connect"
      disabled={!ready}
      saving={connect.isPending}
      onSubmit={() => {
        if (!ready || connect.isPending) return;
        connect.mutate(
          { email: email.trim(), appPassword: appPassword.trim() },
          {
            onSuccess: () => {
              props.onClose();
              appToast.success("Inbox turned on");
            },
            onError: (error) =>
              appToast.error("Couldn't connect iCloud", { description: error.message }),
          },
        );
      }}
    >
      <TextField
        isRequired
        type="email"
        autoFocus={!reconnecting}
        isReadOnly={reconnecting}
        value={email}
        onChange={setEmail}
      >
        <Label>Email</Label>
        <Input placeholder="you@icloud.com" autoComplete="email" />
      </TextField>
      <TextField
        isRequired
        type="password"
        autoFocus={reconnecting}
        value={appPassword}
        onChange={setAppPassword}
      >
        <Label>App-specific password</Label>
        <Input placeholder="xxxx-xxxx-xxxx-xxxx" autoComplete="off" />
      </TextField>
    </SettingsFormDialog>
  );
}
