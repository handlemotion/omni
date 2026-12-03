import { useState, type ReactNode } from "react";
import { IconPlus } from "@/components/icons/central";
import { EmptyState } from "@/components/empty/empty-state";
import { Button } from "@/components/ui/button";
import { useMember } from "@/hooks/use-session.ts";
import { StorageFrame } from "./storage-frame.tsx";
import { NewTeamspaceDialog, type SpaceLinks } from "./teamspace-dialogs.tsx";

/** A module's screen when the member is in no space: the way to make one. */
export function NoTeamspaces(props: { title: string; actions?: ReactNode; links: SpaceLinks }) {
  const [open, setOpen] = useState(false);
  const self = useMember().member.id;
  return (
    <StorageFrame title={<h1 className="text-md">{props.title}</h1>} actions={props.actions}>
      <div className="flex flex-1 flex-col">
        <EmptyState figure="drawer" title="No spaces yet">
          <Button onPress={() => setOpen(true)}>
            <IconPlus data-slot="icon" />
            New space
          </Button>
        </EmptyState>
      </div>
      {open && (
        <NewTeamspaceDialog selfId={self} links={props.links} onClose={() => setOpen(false)} />
      )}
    </StorageFrame>
  );
}
