import type { Thread } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  IconArrowLeft,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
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
import { useMarkRead, useMoveToTrash, useToggleLabel } from "@/hooks/use-mail-actions.ts";
import { announce } from "@/hooks/use-shortcuts.ts";
import { isLabelled, rowLabels } from "@/lib/labels.ts";
import { leavesView } from "@/lib/threads.ts";

/**
 * The open conversation's top bar. Multi-message threads show message count, labels, and thread
 * actions over the cards; single-message emails unify thread actions into the message header and
 * keep this bar only for phone navigation (Back / previous / next).
 */
export function ConversationHeader({
  thread,
  single,
  scrolled,
}: {
  thread: Thread;
  single?: boolean;
  scrolled?: boolean;
}) {
  if (single) {
    return (
      <header className="shrink-0 bg-background md:hidden">
        <div className="flex h-bar items-center gap-2 px-2">
          <Steps threadId={thread.id} />
        </div>
      </header>
    );
  }
  const count = thread.messages.length;
  const islandBorder = scrolled ? "border-foreground/6" : "border-transparent";
  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 shrink-0">
      <div className="flex items-center gap-2 p-2 md:p-3">
        <div
          className={`pointer-events-auto flex h-8 min-w-0 items-center gap-1.5 rounded-full border bg-background px-3 transition-colors duration-150 md:hidden ${islandBorder}`}
        >
          <Steps threadId={thread.id} />
        </div>
        <div
          className={`pointer-events-auto flex h-8 min-w-0 items-center gap-2 rounded-full border bg-background ps-3 pe-3 transition-colors duration-150 has-[[data-slot=thread-labels]]:pe-1.5 ${islandBorder}`}
        >
          <span className="shrink-0 truncate text-xs font-medium text-muted-foreground tabular-nums">
            {count} {count === 1 ? "Message" : "Messages"}
          </span>
          <ThreadLabels thread={thread} />
        </div>
        <div
          className={`pointer-events-auto ms-auto flex h-8 shrink-0 items-center gap-0.5 rounded-full border bg-background px-1.5 py-0.5 transition-colors duration-150 ${islandBorder}`}
        >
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

export function ThreadActions({ thread, compact }: { thread: Thread; compact?: boolean }) {
  const list = useOpenList();
  const row = list?.rows.find((each) => each.id === thread.id);
  const size = compact ? "sq-xs" : "sq-sm";
  return (
    <>
      <ReadAction threadId={thread.id} unread={row?.unread ?? !thread.read} size={size} />
      {row?.labels && <LabelAction row={row} size={size} />}
      {list?.view !== "trash" && <TrashAction threadId={thread.id} size={size} />}
      <span className="contents max-md:hidden">
        <CloseAction label="Close" icon={<IconX />} size={size} />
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
