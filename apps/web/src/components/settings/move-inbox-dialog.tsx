import type { Workspace } from "@omni/client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Label } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { appToast } from "@/components/ui/toast";
import { api, call } from "@/lib/api.ts";
import { keys } from "@/lib/query-keys.ts";
import { SettingsFormDialog } from "./kit/settings-stacked-dialog";
import { WorkspaceAvatar } from "./workspace-pages";

export interface MovingInbox {
  mailboxId: string;
  address: string;
}

export function MoveInboxDialog(props: {
  inbox: MovingInbox | null;
  destinations: Workspace[];
  onClose: () => void;
}) {
  const client = useQueryClient();
  const transfer = useMutation({
    meta: { handlesError: true },
    mutationFn: (input: { mailboxId: string; organizationId: string }) =>
      call(
        api.connect[":mailboxId"].transfer.$post({
          param: { mailboxId: input.mailboxId },
          json: { organizationId: input.organizationId },
        }),
      ),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.googleAccounts() }),
        client.invalidateQueries({ queryKey: keys.microsoftAccounts() }),
        client.invalidateQueries({ queryKey: keys.icloudAccounts() }),
        client.invalidateQueries({ queryKey: keys.mailboxes() }),
        client.invalidateQueries({ queryKey: keys.workspaceMailboxes() }),
        client.invalidateQueries({ queryKey: keys.workspaces() }),
      ]),
  });
  const [shown, setShown] = useState(props.inbox);
  if (props.inbox && props.inbox !== shown) setShown(props.inbox);
  const [selectedId, setSelectedId] = useState("");
  const targetId = props.destinations.some((w) => w.id === selectedId)
    ? selectedId
    : (props.destinations[0]?.id ?? "");
  const target = props.destinations.find((w) => w.id === targetId);

  return (
    <SettingsFormDialog
      isOpen={props.inbox !== null}
      onOpenChange={(open) => !open && props.onClose()}
      title={`Move ${shown?.address ?? "inbox"}`}
      action="Move inbox"
      disabled={!shown || !target}
      saving={transfer.isPending}
      onSubmit={() =>
        shown &&
        target &&
        transfer.mutate(
          { mailboxId: shown.mailboxId, organizationId: target.id },
          {
            onSuccess: () => {
              props.onClose();
              appToast.success(`${shown.address} moved to ${target.name}`);
            },
            onError: (error) =>
              appToast.error(error.message || `${shown.address} could not be moved.`),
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
