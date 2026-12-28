import { Fragment } from "react";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionTerm,
} from "@/components/ui/description-list";
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAvailableShortcuts } from "@/hooks/use-shortcuts.ts";
import { keyLabel, SHORTCUT_IDS, SHORTCUTS, type KeySequence } from "@/lib/shortcuts.ts";

export function ShortcutListDialog(props: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const available = useAvailableShortcuts();
  return (
    <Dialog isOpen={props.isOpen} onOpenChange={props.onOpenChange} size="md">
      <DialogHeader>
        <DialogTitle>Keyboard shortcuts</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <DescriptionList>
          {SHORTCUT_IDS.filter((id) => available.has(id)).map((id) => (
            <Fragment key={id}>
              <DescriptionTerm>{SHORTCUTS[id].label}</DescriptionTerm>
              <DescriptionDetails>
                {SHORTCUTS[id].keys.map((sequence, i) => (
                  <Fragment key={sequence.join(" ")}>
                    {i > 0 && " or "}
                    <Keys sequence={sequence} />
                  </Fragment>
                ))}
              </DescriptionDetails>
            </Fragment>
          ))}
        </DescriptionList>
      </DialogBody>
    </Dialog>
  );
}

function Keys({ sequence }: { sequence: KeySequence }) {
  return sequence.map((key, i) => (
    <Fragment key={key}>
      {i > 0 && " then "}
      <kbd>{keyLabel(key).join(" ")}</kbd>
    </Fragment>
  ));
}
