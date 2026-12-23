import type { Thread } from "@omni/client";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconMail,
  IconMailOpen,
  IconMaximize,
  IconMinimize,
  IconTag,
  IconTrash,
  IconX,
} from "@/components/icons/central";
import { LabelDot, LabelPill } from "@/components/inbox/label-chip";
import { useOpenList } from "@/components/inbox/open-list";
import type { ListRow } from "@/components/inbox/thread-list";
import { PageNav } from "@/components/shell/page-nav";
import { BAR, useInShellPanel } from "@/components/shell/shell-panel";
import { Button, PageBarActions } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useFullScreen } from "@/hooks/use-full-screen.ts";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMarkRead, useMoveToTrash, useToggleLabel } from "@/hooks/use-mail-actions.ts";
import { announce } from "@/hooks/use-shortcuts.ts";
import { isLabelled, rowLabels } from "@/lib/labels.ts";
import { leavesView } from "@/lib/threads.ts";
import { ThreadSwitcher } from "./thread-switcher.tsx";

/**
 * The open conversation's header, which stays put while the messages scroll: a bar that closes it
 * and steps through the list on the left, with what to do with the thread on the right; under it
 * the subject and the thread's labels. The bar's buttons keep 8px on top and at both sides; all
 * under it starts at 16px, level with the glyph in the first button.
 */
export function ConversationHeader({
  thread,
  subject,
  position,
}: {
  thread: Thread;
  subject: string;
  position?: { current: number; total: number } | undefined;
}) {
  const [fullScreen, toggleFullScreen] = useFullScreen();
  const inPanel = useInShellPanel();
  const list = useOpenList();
  const row = list?.rows.find((each) => each.id === thread.id);
  const allLabels = useLabels().data;
  const labels = row ? rowLabels(allLabels, row) : [];
  return (
    <header className={`shrink-0 ${BAR} ${fullScreen || inPanel ? "" : "border-s"}`}>
      <div className="flex h-bar items-center gap-1.5 px-2">
        <PageBarActions>
          {fullScreen && <PageNav />}
          <Steps threadId={thread.id} />
          {fullScreen && (
            <div className="flex min-w-0 items-center">
              <ThreadSwitcher threadId={thread.id} />
            </div>
          )}
          <div className="ms-auto flex shrink-0 items-center gap-1.5">
            <ReadAction threadId={thread.id} unread={row?.unread ?? !thread.read} />
            {row?.labels && <LabelAction row={row} />}
            <Action label={fullScreen ? "Side by side" : "Full screen"} onPress={toggleFullScreen}>
              {fullScreen ? <IconMinimize /> : <IconMaximize />}
            </Action>
            {list?.view !== "trash" && <TrashAction threadId={thread.id} />}
          </div>
        </PageBarActions>
      </div>
      <div className="flex flex-col gap-2 ps-3.5 pe-4 pt-2 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <Heading
            level={2}
            className="line-clamp-2 min-w-0 text-pretty"
            title={subject || undefined}
          >
            {subject || "(no subject)"}
          </Heading>
          {position && position.total > 1 && (
            <span
              aria-label={`Email ${position.current} of ${position.total}`}
              className="shrink-0 text-xs text-subtle-foreground tabular-nums"
            >
              {position.current}/{position.total}
            </span>
          )}
        </div>
        {labels.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {labels.map((label) => (
              <LabelPill key={label.id} label={label} />
            ))}
          </div>
        )}
      </div>
    </header>
  );
}

function Steps({ threadId }: { threadId: string }) {
  const list = useOpenList();
  const navigate = useNavigate();
  if (!list) return null;
  const { closeHref, href, rows } = list;
  const at = rows.findIndex((row) => row.id === threadId);
  const go = (id: string | undefined) => (id ? () => void navigate({ href: href(id) }) : undefined);
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {closeHref && (
        <Action label="Close" onPress={() => void navigate({ href: closeHref })}>
          <IconX />
        </Action>
      )}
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
      <Button intent="ghost" size="sq-sm" aria-label="Label">
        <IconTag />
      </Button>
      <Menu placement="bottom end" aria-label="Label">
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
