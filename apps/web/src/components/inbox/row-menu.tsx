import { useNavigate } from "@tanstack/react-router";
import type { ReactNode, RefObject } from "react";
import { requestCompose } from "@/components/compose/composer-state";
import {
  IconCheck,
  IconCircleAlert,
  IconForward,
  IconInbox,
  IconMail,
  IconMailOpen,
  IconReply,
  IconTag,
  IconTrash,
  IconX,
} from "@/components/icons/central";
import { labelDotIcon } from "@/components/inbox/label-chip";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { useLabels } from "@/hooks/use-labels.ts";
import {
  useMarkRead,
  useMarkSpam,
  useMoveToTrash,
  useToggleLabel,
} from "@/hooks/use-mail-actions.ts";
import { isLabelled } from "@/lib/labels.ts";
import type { ThreadListActions } from "@/hooks/use-thread-list-shortcuts.ts";
import type { MailLabel, ThreadView } from "@/lib/types.ts";
import { offerUndo } from "@/lib/undo.ts";
import type { ListRow } from "./thread-list.tsx";

/**
 * The list's rows with their context menu: a right-click (or a long press, or Shift+F10 on the
 * focused row) opens the row's actions at the pointer, on the whole selection when the row is in
 * it. One menu for the whole list, since only the rows on screen exist. Off a row, the areas
 * around the list (and the app's fallback) answer.
 */
export function RowMenu(props: {
  rows: ListRow[];
  href: (threadId: string) => string;
  /** The list's own actions (the keys'), which know its selection and cursor; unset on a list without them. */
  actions: RefObject<ThreadListActions | null>;
  /** Current mail view, used to tailor folder actions (Spam vs Not spam, hide Trash in Trash). */
  view?: ThreadView;
  /** Called after dismissing a row from the current view so an open thread can move to the next one. */
  onDismiss?: (id: string) => void;
  children: ReactNode;
}) {
  const run = useRowActions(props.href, props.actions, props.onDismiss);
  const labels = useLabels().data ?? [];
  const labelItems = (row: ListRow) =>
    labels.map((label) => {
      return {
        icon: isLabelled(row, label) ? IconCheck : labelDotIcon(label.color),
        label: label.name,
        onAction: () => run.label(row, label),
      };
    });
  const inTrash = props.view === "trash";
  const inSpam = props.view === "spam";
  const inSent = props.view === "sent";
  const entries = (row: ListRow) => {
    const view = labels.find((label) => label.id === row.listLabel);
    const spamEntry = inSpam
      ? { icon: IconInbox, label: "Not spam", onAction: () => run.spam(row, false) }
      : !inSent && {
          icon: IconCircleAlert,
          label: "Report spam",
          onAction: () => run.spam(row, true),
        };
    const trashEntry = !inTrash && {
      icon: IconTrash,
      label: "Move to trash",
      onAction: () => run.trash(row),
    };
    return [
      { icon: IconReply, label: "Reply", onAction: () => run.compose(row.id, "reply") },
      { icon: IconForward, label: "Forward", onAction: () => run.compose(row.id, "forward") },
      "separator",
      view &&
        isLabelled(row, view) && {
          icon: IconX,
          label: "Dismiss",
          onAction: () => run.dismiss(row, view),
        },
      row.labels && { icon: IconTag, label: "Views", items: labelItems(row) },
      {
        icon: row.unread ? IconMailOpen : IconMail,
        label: row.unread ? "Mark read" : "Mark unread",
        onAction: () => run.read(row),
      },
      (spamEntry || trashEntry) && "separator",
      spamEntry,
      trashEntry,
    ] satisfies ContextMenuEntry[];
  };
  const menu = contextMenuProps((target) => {
    const key = target.closest("[data-key]")?.getAttribute("data-key");
    const row = key ? props.rows.find((r) => r.id === key) : undefined;
    return row ? entries(row) : null;
  }, "Thread actions");

  return (
    <div className="flex min-h-0 flex-1 flex-col" {...menu}>
      {props.children}
    </div>
  );
}

function useRowActions(
  href: (threadId: string) => string,
  actions: RefObject<ThreadListActions | null>,
  onDismiss?: (id: string) => void,
) {
  const navigate = useNavigate();
  const markRead = useMarkRead();
  const markSpam = useMarkSpam();
  const toggleLabel = useToggleLabel();
  const moveToTrash = useMoveToTrash();
  return {
    compose: (id: string, kind: "reply" | "forward") => {
      requestCompose({ threadId: id, kind });
      void navigate({ href: href(id) });
    },
    label: toggleLabel,
    dismiss: (row: ListRow, view: MailLabel) => {
      toggleLabel(row, view);
      onDismiss?.(row.id);
      const without = { ...row, lane: null, labels: row.labels?.filter((id) => id !== view.id) };
      offerUndo(`Dismissed from ${view.name}`, () => toggleLabel(without, view));
    },
    read: ({ id, unread }: ListRow) => {
      if (actions.current) return actions.current.read(id);
      markRead.mutate({ threadId: id, read: unread });
    },
    spam: ({ id }: ListRow, into: boolean) => {
      if (actions.current) return actions.current.spam(id, into);
      markSpam.mutate({ threadId: id, spam: into });
    },
    trash: ({ id }: ListRow) => {
      if (actions.current) return actions.current.trash(id);
      moveToTrash.mutate({ threadId: id });
    },
  };
}
