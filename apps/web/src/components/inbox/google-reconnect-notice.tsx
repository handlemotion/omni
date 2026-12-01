import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/note";
import { useConnectGoogle, useGoogleAccounts } from "@/hooks/use-google-connection";

export function GoogleReconnectNotice() {
  const { data } = useGoogleAccounts();
  const connect = useConnectGoogle("settings");
  const account = data?.accounts.find(({ status }) => status === "error");
  if (!account) return null;
  const { address } = account;

  return (
    <Note
      indicator={false}
      role="alert"
      className="mx-2.5 block w-auto shrink-0 border-0 bg-mail-sign-in px-3 py-0 text-sm text-primary-foreground"
    >
      <div className="flex h-10 items-center justify-between gap-3">
        <span className="min-w-0 truncate" title={address}>
          Can't sign in to {address}
        </span>
        {data?.available && (
          <Button
            size="sm"
            intent="outline"
            className="shrink-0 border-primary-foreground/60 shadow-none [--btn-bg:transparent] [--btn-foreground:var(--color-primary-foreground)] [--btn-outline:var(--color-primary-foreground)] [--btn-overlay:color-mix(in_srgb,var(--color-foreground)_10%,transparent)]"
            aria-label={`Reconnect ${address}`}
            isPending={connect.isPending && connect.variables === address}
            isDisabled={connect.isPending && connect.variables !== address}
            onPress={() => connect.mutate(address)}
          >
            Reconnect
          </Button>
        )}
      </div>
    </Note>
  );
}
