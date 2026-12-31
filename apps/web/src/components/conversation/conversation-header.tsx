import type { Thread } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCircleAlert,
  IconInbox,
  IconMail,
  IconMailOpen,
  IconTag,
  IconTrash,
  IconX,
} from "@/components/icons/central";
import { LabelDot, LabelPill } from "@/components/inbox/label-chip";
import { nextThreadHref, useOpenList } from "@/components/inbox/open-list";
import type { ListRow } from "@/components/inbox/thread-list";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useLabels } from "@/hooks/use-labels.ts";
import {
  useMarkRead,
  useMarkSpam,
  useMoveToTrash,
  useToggleLabel,
} from "@/hooks/use-mail-actions.ts";
import { announce } from "@/hooks/use-shortcuts.ts";
import { isLabelled, rowLabels } from "@/lib/labels.ts";
import { leavesView } from "@/lib/threads.ts";

/**
 * The open conversation's top toolbar, shown for both single emails and multi-message threads:
 * message count and thread labels on the left (plus Back / previous / next on a phone), and
 * thread-level actions on the right.
 */
export function ConversationHeader({
  thread,
  hideLabels,
}: {
  thread: Thread;
  hideLabels?: boolean;
}) {
  const count = thread.messages.length;
  return (
    <header className="relative z-20 shrink-0 border-b border-foreground/6 bg-background">
      <div className="flex h-bar items-center gap-2 px-2 md:ps-5 md:pe-3.5">
        <div className="flex min-w-0 shrink-0 items-center gap-1 md:hidden">
          <Steps threadId={thread.id} />
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 truncate text-xs font-medium text-muted-foreground tabular-nums">
            {count} {count === 1 ? "Message" : "Messages"}
          </span>
          {!hideLabels && <ThreadLabels thread={thread} />}
        </div>
        <div className="ms-auto flex shrink-0 items-center gap-0.5">
          <ThreadActions thread={thread} />
        </div>
      </div>
    </header>
  );
}

export function ThreadLabels({ thread }: { thread: Thread }) {
  const list = useOpenList();
  const row = list?.rows.find((each) => each.id === thread.id);
  const allLabels = useLabels().data;
  const labels = row ? rowLabels(allLabels, row) : [];
  if (!labels.length) return null;
  return (
    <div data-slot="thread-labels" className="flex min-w-0 flex-wrap items-center gap-1.5">
      {labels.map((label) => (
        <LabelPill key={label.id} label={label} />
      ))}
    </div>
  );
}

export function ThreadActions({ thread }: { thread: Thread }) {
  const list = useOpenList();
  const row = list?.rows.find((each) => each.id === thread.id);
  return (
    <>
      <ReadAction threadId={thread.id} unread={row?.unread ?? !thread.read} />
      {row?.labels && <LabelAction row={row} />}
      {list?.view !== "sent" && <SpamAction threadId={thread.id} inSpam={list?.view === "spam"} />}
      {list?.view !== "trash" && <TrashAction threadId={thread.id} />}
      <span className="contents max-md:hidden">
        <CloseAction label="Close" icon={<IconX />} />
      </span>
    </>
  );
}

function Steps({ threadId }: { threadId: string }) {
  const list = useOpenList();
  const navigate = useNavigate();
  if (!list) return null;
  const { href, rows } = list;
  const at = rows.findIndex((row) => row.id === threadId);
  const go = (id: string | undefined) => (id ? () => void navigate({ href: href(id) }) : undefined);
  return (
    <div className="flex shrink-0 items-center gap-1.5 md:hidden">
      <CloseAction label="Back" icon={<IconArrowLeft />} />
      {at !== -1 && (
        <>
          <Action label="Previous email" onPress={go(rows[at - 1]?.id)}>
            <IconChevronUp />
          </Action>
          <Action label="Next email" onPress={go(rows[at + 1]?.id)}>
            <IconChevronDown />
          </Action>
        </>
      )}
    </div>
  );
}

function CloseAction({
  label,
  icon,
  size = "sq-sm",
}: {
  label: string;
  icon: ReactNode;
  size?: "sq-xs" | "sq-sm";
}) {
  const closeHref = useOpenList()?.closeHref;
  const navigate = useNavigate();
  if (!closeHref) return null;
  return (
    <Action label={label} size={size} onPress={() => void navigate({ href: closeHref })}>
      {icon}
    </Action>
  );
}

function ReadAction({
  threadId,
  unread,
  size = "sq-sm",
}: {
  threadId: string;
  unread: boolean;
  size?: "sq-xs" | "sq-sm";
}) {
  const markRead = useMarkRead();
  return (
    <Action
      label={unread ? "Mark read" : "Mark unread"}
      size={size}
      onPress={() => markRead.mutate({ threadId, read: unread })}
    >
      {unread ? <IconMailOpen /> : <IconMail />}
    </Action>
  );
}

function LabelAction({ row, size = "sq-sm" }: { row: ListRow; size?: "sq-xs" | "sq-sm" }) {
  const list = useOpenList();
  const navigate = useNavigate();
  const labels = useLabels().data ?? [];
  const toggle = useToggleLabel();
  return (
    <MenuTrigger>
      <Button
        intent="ghost"
        size={size}
        aria-label="Views"
        className="text-subtle-foreground hover:text-foreground"
      >
        <IconTag />
      </Button>
      <Menu placement="bottom end" aria-label="Views">
        {labels.map((label) => (
          <MenuItem
            key={label.id}
            textValue={label.name}
            onAction={() => {
              const removingCurrentView = isLabelled(row, label) && row.listLabel === label.id;
              toggle(row, label);
              if (removingCurrentView && list) {
                const to = nextThreadHref(list, row.id);
                if (to) void navigate({ href: to });
              }
            }}
          >
            {isLabelled(row, label) ? (
              <IconCheck data-slot="icon" />
            ) : (
              <LabelDot color={label.color} />
            )}
            <MenuLabel>{label.name}</MenuLabel>
          </MenuItem>
        ))}
      </Menu>
    </MenuTrigger>
  );
}

function SpamAction({
  threadId,
  inSpam,
  size = "sq-sm",
}: {
  threadId: string;
  inSpam: boolean;
  size?: "sq-xs" | "sq-sm";
}) {
  const list = useOpenList();
  const navigate = useNavigate();
  const markSpam = useMarkSpam();
  const into = !inSpam;
  const run = () => {
    markSpam.mutate({ threadId, spam: into });
    announce(into ? "Thread reported as spam" : "Thread moved to Inbox");
    if (!list || !leavesView(into ? "spam" : "notSpam", list.view)) return;
    const to = nextThreadHref(list, threadId);
    if (to) void navigate({ href: to });
  };
  return (
    <Action label={inSpam ? "Not spam" : "Report spam"} size={size} onPress={run}>
      {inSpam ? <IconInbox /> : <IconCircleAlert />}
    </Action>
  );
}

function TrashAction({ threadId, size = "sq-sm" }: { threadId: string; size?: "sq-xs" | "sq-sm" }) {
  const list = useOpenList();
  const navigate = useNavigate();
  const moveToTrash = useMoveToTrash();
  const trash = () => {
    moveToTrash.mutate({ threadId });
    announce("Thread moved to Trash");
    if (!list || !leavesView("trash", list.view)) return;
    const to = nextThreadHref(list, threadId);
    if (to) void navigate({ href: to });
  };
  return (
    <Action label="Move to trash" size={size} onPress={trash}>
      <IconTrash />
    </Action>
  );
}

function Action(props: {
  label: string;
  size?: "sq-xs" | "sq-sm";
  onPress: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size={props.size ?? "sq-sm"}
        aria-label={props.label}
        className="text-subtle-foreground hover:text-foreground"
        isDisabled={!props.onPress}
        onPress={() => props.onPress?.()}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}
