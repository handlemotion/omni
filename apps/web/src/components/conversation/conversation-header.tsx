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
import { useOpenList } from "@/components/inbox/open-list";
import type { ListRow } from "@/components/inbox/thread-list";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMarkRead, useMoveToTrash, useToggleLabel } from "@/hooks/use-mail-actions.ts";
import { announce } from "@/hooks/use-shortcuts.ts";
import { isLabelled, rowLabels } from "@/lib/labels.ts";
import { leavesView } from "@/lib/threads.ts";

/**
 * The open conversation's header, which stays put while the messages scroll: on desktop the subject
 * sits on the same row as the thread's actions and Close; on a phone, Back and stepping through the
 * list share the top row with the actions above the subject. Labels sit under the subject.
 */
export function ConversationHeader({ thread, subject }: { thread: Thread; subject: string }) {
  const list = useOpenList();
  const row = list?.rows.find((each) => each.id === thread.id);
  const allLabels = useLabels().data;
  const labels = row ? rowLabels(allLabels, row) : [];
  return (
    <header className="shrink-0 border-b bg-background">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-2 py-2 md:flex-nowrap md:items-start md:px-5 md:py-3.5">
        <Steps threadId={thread.id} />
        <Heading
          level={2}
          className="order-last line-clamp-2 min-w-0 basis-full px-3 pb-1 text-lg/7 font-semibold text-pretty md:order-none md:flex-1 md:basis-0 md:px-0 md:pt-0.5 md:pb-0"
          title={subject || undefined}
        >
          {subject || "(no subject)"}
        </Heading>
        <div className="ms-auto flex shrink-0 items-center gap-1">
          <ReadAction threadId={thread.id} unread={row?.unread ?? !thread.read} />
          {row?.labels && <LabelAction row={row} />}
          {list?.view !== "trash" && <TrashAction threadId={thread.id} />}
          <span className="contents max-md:hidden">
            <CloseAction label="Close" icon={<IconX />} />
          </span>
        </div>
      </div>
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-5 pb-3">
          {labels.map((label) => (
            <LabelPill key={label.id} label={label} />
          ))}
        </div>
      )}
    </header>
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

function CloseAction({ label, icon }: { label: string; icon: ReactNode }) {
  const closeHref = useOpenList()?.closeHref;
  const navigate = useNavigate();
  if (!closeHref) return null;
  return (
    <Action label={label} onPress={() => void navigate({ href: closeHref })}>
      {icon}
    </Action>
  );
}

function ReadAction({ threadId, unread }: { threadId: string; unread: boolean }) {
  const markRead = useMarkRead();
  return (
    <Action
      label={unread ? "Mark read" : "Mark unread"}
      onPress={() => markRead.mutate({ threadId, read: unread })}
    >
      {unread ? <IconMailOpen /> : <IconMail />}
    </Action>
  );
}

function LabelAction({ row }: { row: ListRow }) {
  const labels = useLabels().data ?? [];
  const toggle = useToggleLabel();
  return (
    <MenuTrigger>
      <Button intent="ghost" size="sq-sm" aria-label="Views">
        <IconTag />
      </Button>
      <Menu placement="bottom end" aria-label="Views">
        {labels.map((label) => (
          <MenuItem key={label.id} textValue={label.name} onAction={() => toggle(row, label)}>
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

function TrashAction({ threadId }: { threadId: string }) {
  const list = useOpenList();
  const navigate = useNavigate();
  const moveToTrash = useMoveToTrash();
  const trash = () => {
    moveToTrash.mutate({ threadId });
    announce("Thread moved to Trash");
    if (!list || !leavesView("trash", list.view)) return;
    const at = list.rows.findIndex((row) => row.id === threadId);
    const next = at === -1 ? undefined : (list.rows[at + 1] ?? list.rows[at - 1]);
    const to = next ? list.href(next.id) : list.closeHref;
    if (to) void navigate({ href: to });
  };
  return (
    <Action label="Move to trash" onPress={trash}>
      <IconTrash />
    </Action>
  );
}

function Action(props: { label: string; onPress: (() => void) | undefined; children: ReactNode }) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={props.label}
        isDisabled={!props.onPress}
        onPress={() => props.onPress?.()}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}
