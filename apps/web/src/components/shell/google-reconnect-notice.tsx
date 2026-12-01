import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/note";
import { useConnectGoogle, useGoogleAccounts } from "@/hooks/use-google-connection";

export function GoogleReconnectNotice() {
  const { data } = useGoogleAccounts();
  const connect = useConnectGoogle("settings");
  if (!data) return null;
  const failed = data.accounts.filter(({ status }) => status === "error");
  if (!failed.length) return null;

  return (
    <div className="max-h-1/3 shrink-0 space-y-3 overflow-y-auto p-4">
      {failed.map(({ mailboxId, address }) => (
        <Note key={mailboxId} intent="warning" role="alert">
          <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
            <span className="wrap-anywhere">Can't sign in to {address}</span>
            {data.available && (
              <Button
                size="sm"
                intent="outline"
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
      ))}
    </div>
  );
}
