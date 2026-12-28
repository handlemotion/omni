import type { Mailbox } from "@omni/client";
import { useParams } from "@tanstack/react-router";
import { memo, useMemo, useRef } from "react";
import { SkeletonBox } from "skullet/react";
import { SenderAvatar, byAddress } from "@/components/avatar/sender-avatar";
import { GridListHeader, GridListItem } from "@/components/ui/grid-list";
import type { ListRow } from "@/components/inbox/thread-list";
import { TopFade } from "@/components/ui/top-fade";
import { MailboxAvatar } from "@/components/avatar/mailbox-avatar";
import { LabelPill } from "@/components/inbox/label-chip";
import { rowLabels } from "@/lib/labels.ts";
import { rowTime } from "@/lib/dates.ts";
import { easeSticky } from "@/lib/eased-sticky.ts";
import type { MailLabel } from "@/lib/types.ts";

const HOVER_INTENT = 80;
const HEADER_EASE = 0.2;
const SENDER = "w-[min(--spacing(44),25%)] shrink-0";
const SUBJECT = "ms-3 min-w-0 flex-1 @2xl:w-[32%] @2xl:max-w-100 @2xl:flex-none";

export interface RowMailboxInfo {
  mailbox: Mailbox;
  name: string;
}

function useHoverIntent(threadId: string, prefetch: (id: string) => void) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return useMemo(
    () => ({
      start: () => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => prefetch(threadId), HOVER_INTENT);
      },
      end: () => clearTimeout(timer.current),
    }),
    [prefetch, threadId],
  );
}

export const ThreadRow = memo(function ThreadRow({
  thread,
  href,
  allLabels,
  mailbox,
  prefetch,
}: {
  thread: ListRow;
  href: string;
  allLabels: MailLabel[] | undefined;
  mailbox: RowMailboxInfo | undefined;
  prefetch: (id: string) => void;
}) {
  const sender = thread.sender;
  const tone = thread.unread ? "text-foreground" : "text-muted-foreground";
  const hover = useHoverIntent(thread.id, prefetch);
  const isOpen = useParams({ strict: false, select: (p) => p.threadId === thread.id });
  const labels = rowLabels(allLabels, thread).filter((l) => l.id !== thread.listLabel);
  return (
    <GridListItem
      id={thread.id}
      href={href}
      onHoverStart={hover.start}
      onHoverEnd={hover.end}
      textValue={`${sender} ${thread.subject}`}
      checkbox={false}
      className={`mx-2.5 h-10 gap-3 rounded-[14px] px-3 md:ms-1 selected:bg-primary-subtle selected:hover:bg-primary/18 ${isOpen ? "bg-accent hover:bg-secondary" : ""}`}
    >
      <span className="flex w-1.5 shrink-0">
        {thread.unread ? (
          <span aria-label="Unread" className="size-1.5 rounded-full bg-primary" />
        ) : (
          <span className="size-1.5 rounded-full bg-subtle-foreground/50" />
        )}
      </span>
      <span className={`${SENDER} flex items-center gap-1.5`}>
        <span className={`min-w-0 truncate ${tone}`}>{sender}</span>
        {(thread.count ?? 0) > 1 && (
          <span className="shrink-0 text-xs text-subtle-foreground tabular-nums">
            {thread.count}
          </span>
        )}
      </span>
      <SenderAvatar
        isSquare
        who={byAddress(thread.senderAddress)}
        name={sender}
        className="shrink-0 bg-foreground/7 text-foreground outline-0 [--avatar-radius:var(--radius-sm)] [--avatar-size:--spacing(5)]"
      />
      <span className={`${SUBJECT} flex items-center gap-2 overflow-hidden`}>
        {labels.map((label) => (
          <LabelPill key={label.id} label={label} />
        ))}
        <span className={`min-w-0 truncate ${tone}`}>{thread.subject || "(no subject)"}</span>
      </span>
      <span className="hidden min-w-0 flex-1 truncate text-subtle-foreground @2xl:block">
        {thread.snippet}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {mailbox && <RowMailbox info={mailbox} />}
        {thread.date && (
          <span className="min-w-13 text-end text-xs whitespace-nowrap text-subtle-foreground tabular-nums">
            {rowTime(thread.date)}
          </span>
        )}
      </span>
    </GridListItem>
  );
});

interface StickyFadeEntry {
  stuck: HTMLElement;
  section: HTMLElement;
  last: string;
}

interface ListFadeBatch {
  entries: Set<StickyFadeEntry>;
  raf: number | null;
  flush: () => void;
  schedule: () => void;
}

const listFadeBatches = new WeakMap<Element, ListFadeBatch>();

function getFadeBatch(list: Element) {
  const existing = listFadeBatches.get(list);
  if (existing) return existing;
  const entries = new Set<StickyFadeEntry>();
  const batch: ListFadeBatch = {
    entries,
    raf: null,
    flush() {
      batch.raf = null;
      if (entries.size === 0) return;
      const listTop = list.getBoundingClientRect().top;
      const reads: [StickyFadeEntry, string][] = [];
      for (const entry of entries) {
        const past = listTop - entry.section.getBoundingClientRect().top;
        const next = `${Math.max(0, Math.min(past * 2, 40))}px`;
        if (next !== entry.last) reads.push([entry, next]);
      }
      for (const [entry, next] of reads) {
        entry.last = next;
        entry.stuck.style.setProperty("--fade-in", next);
      }
    },
    schedule() {
      if (batch.raf !== null) return;
      batch.raf = requestAnimationFrame(batch.flush);
    },
  };
  list.addEventListener("scroll", batch.schedule, { passive: true });
  listFadeBatches.set(list, batch);
  return batch;
}

function RowMailbox({ info: { mailbox, name } }: { info: RowMailboxInfo }) {
  return (
    <span
      title={mailbox.address}
      aria-label={`In ${mailbox.address}`}
      className="flex shrink-0 opacity-70"
    >
      <MailboxAvatar
        mailbox={mailbox}
        name={name}
        className="bg-foreground/7 text-foreground outline-0 [--avatar-radius:9999px] [--avatar-size:--spacing(4)]"
      />
    </span>
  );
}

const stickHeader = (header: HTMLElement | null) => {
  const stuck = header?.parentElement;
  const section = stuck?.parentElement;
  const list = header?.closest("[data-slot=grid-list]");
  if (!stuck || !section || !list) return undefined;
  const batch = getFadeBatch(list);
  const entry: StickyFadeEntry = { stuck, section, last: "" };
  batch.entries.add(entry);
  batch.schedule();
  let cancelled = false;
  let stopEasing: (() => void) | undefined;
  const raf = requestAnimationFrame(() => {
    if (cancelled || !stuck.isConnected) return;
    stopEasing = easeSticky(stuck, { distance: HEADER_EASE, leave: false });
  });
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
    batch.entries.delete(entry);
    stopEasing?.();
  };
};

/**
 * A date group's label and how many rows it holds. The hover highlight skips it. 48px, the room
 * above each group; the first is 44px, the list's own inset included. Each sticks
 * to the top of the list until the next one arrives, its label on the workspace name's line and the
 * rows fading out behind it.
 */
export function DateHeader(props: { label: string; count: number; first: boolean }) {
  const { label, count } = props;
  return (
    <GridListHeader
      ref={stickHeader}
      data-fluid-hover-skip
      className={`mx-2.5 flex items-end gap-1.5 px-3 pb-3 text-sm text-muted-foreground md:ms-1 ${props.first ? "h-11" : "h-12"}`}
    >
      <div
        className={`pointer-events-none absolute inset-x-0 -z-1 h-17 overflow-hidden ${props.first ? "top-0" : "top-1"}`}
      >
        <TopFade under="date" />
      </div>
      {label}
      <span className="text-subtle-foreground tabular-nums">{count}</span>
    </GridListHeader>
  );
}

/**
 * The list while its rows load, drawn from skullet's boxes on the row's own grid (room for the
 * unread dot, sender, the sender's logo, subject, preview), enough rows to fill the list. Not measured from sample
 * rows: the skeleton is held back 150 ms and usually never shows, and measuring cost every switch.
 */
export function RowBones() {
  return (
    <div className="px-2.5 pt-11">
      {Array.from({ length: 20 }, (_, i) => (
        <div key={i} className="flex h-10 items-center gap-3 px-3">
          <span className="w-1.5 shrink-0" />
          <span className={SENDER}>
            <SkeletonBox width={`${45 + ((i * 17) % 30)}%`} height={10} />
          </span>
          <SkeletonBox width={20} height={20} radius="var(--radius-sm)" />
          <span className="ms-3 min-w-0 flex-1">
            <SkeletonBox width={`${55 + ((i * 23) % 35)}%`} height={10} />
          </span>
        </div>
      ))}
    </div>
  );
}
