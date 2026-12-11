import { useNavigate } from "@tanstack/react-router";
import type { ReactNode, RefObject } from "react";
import { requestCompose } from "@/components/compose/composer-state";
import {
  IconCheck,
  IconForward,
  IconMail,
  IconMailOpen,
  IconReply,
  IconTag,
  IconTrash,
} from "@/components/icons/central";
import { labelDotIcon } from "@/components/inbox/label-chip";
import { contextMenuProps, type ContextMenuEntry } from "@/components/ui/context-menu";
import { useLabels } from "@/hooks/use-labels.ts";
import {
  useMarkRead,
  useMoveToTrash,
  useSetThreadLabel,
  useSetThreadLane,
} from "@/hooks/use-mail-actions.ts";
import type { MailLabel } from "@/lib/types.ts";
import type { ThreadListActions } from "@/hooks/use-thread-list-shortcuts.ts";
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
  /** Mail already in Trash has nowhere further to go. */
  inTrash?: boolean;
  children: ReactNode;
}) {
  const run = useRowActions(props.href, props.actions);
  const labels = useLabels().data ?? [];
  const labelItems = (row: ListRow) =>
    labels.map((label) => {
      const on = label.kind === "ai" ? row.lane === label.id : !!row.labels?.includes(label.id);
      return {
        icon: on ? IconCheck : labelDotIcon(label.color),
        label: label.name,
        onAction: () => run.label(row, label, on),
      };
    });
  const entries = (row: ListRow) =>
    [
      { icon: IconReply, label: "Reply", onAction: () => run.compose(row.id, "reply") },
      { icon: IconForward, label: "Forward", onAction: () => run.compose(row.id, "forward") },
      "separator",
      row.labels && { icon: IconTag, label: "Label", items: labelItems(row) },
      {
        icon: row.unread ? IconMailOpen : IconMail,
        label: row.unread ? "Mark read" : "Mark unread",
        onAction: () => run.read(row),
      },
      !props.inTrash && "separator",
      !props.inTrash && { icon: IconTrash, label: "Move to trash", onAction: () => run.trash(row) },
    ] satisfies ContextMenuEntry[];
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
) {
  const navigate = useNavigate();
  const markRead = useMarkRead();
  const setLabel = useSetThreadLabel();
  const setLane = useSetThreadLane();
  const moveToTrash = useMoveToTrash();
  return {
    compose: (id: string, kind: "reply" | "forward") => {
      requestCompose({ threadId: id, kind });
      void navigate({ href: href(id) });
    },
    label: ({ id, labels = [] }: ListRow, label: MailLabel, on: boolean) => {
      if (label.kind === "ai") {
        const lane = on ? "fyi" : (label.id as "needs_reply" | "waiting_on_them");
        return setLane.mutate({ threadId: id, lane });
      }
      setLabel.mutate({
        threadId: id,
        labelId: label.id,
        on: !on,
        labels: on ? labels.filter((l) => l !== label.id) : [...labels, label.id],
      });
    },
    read: ({ id, unread }: ListRow) => {
      if (actions.current) return actions.current.read(id);
      markRead.mutate({ threadId: id, read: unread });
    },
    trash: ({ id }: ListRow) => {
      if (actions.current) return actions.current.trash(id);
      moveToTrash.mutate({ threadId: id });
    },
  };
}
