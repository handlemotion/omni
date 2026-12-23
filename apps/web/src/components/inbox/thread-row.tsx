import { useRef } from "react";
import { SkeletonBox } from "skullet/react";
import { SenderAvatar, byAddress } from "@/components/avatar/sender-avatar";
import { GridListHeader, GridListItem } from "@/components/ui/grid-list";
import type { ListRow } from "@/components/inbox/thread-list";
import { mailboxName } from "@omni/client";
import { MailboxAvatar } from "@/components/avatar/mailbox-avatar";
import { LabelPill } from "@/components/inbox/label-chip";
import { useLabels } from "@/hooks/use-labels.ts";
import { useMailboxes, usePrefetchThread } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { rowLabels } from "@/lib/labels.ts";
import { rowTime } from "@/lib/dates.ts";

const HOVER_INTENT = 80;
const SENDER = "w-[min(--spacing(56),25%)] shrink-0";

function useHoverIntent(threadId: string) {
  const prefetch = usePrefetchThread();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  return {
    start: () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => prefetch(threadId), HOVER_INTENT);
    },
    end: () => clearTimeout(timer.current),
  };
}

export function ThreadRow({ thread, href }: { thread: ListRow; href: string }) {
  const sender = thread.sender;
  const tone = thread.unread ? "text-foreground" : "text-muted-foreground";
  const hover = useHoverIntent(thread.id);
  const labels = rowLabels(useLabels().data, thread).filter((l) => l.id !== thread.listLabel);
  return (
    <GridListItem
      id={thread.id}
      href={href}
      onHoverStart={hover.start}
      onHoverEnd={hover.end}
      textValue={`${sender} ${thread.subject}`}
      checkbox={false}
      className="mx-2.5 h-10 gap-3 rounded-[10px] px-3 selected:bg-primary-subtle md:mx-7"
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
        className="shrink-0 bg-accent text-foreground outline-0 mix-blend-tint [--avatar-radius:var(--radius-sm)] [--avatar-size:--spacing(5)]"
      />
      <span className="ms-3 flex min-w-0 flex-1 items-center gap-2">
        {labels.map((label) => (
          <LabelPill key={label.id} label={label} />
        ))}
        <span className="min-w-0 flex-1 truncate">
          <span className={tone}>{thread.subject || "(no subject)"}</span>
          {thread.snippet && <span className="ms-2 text-subtle-foreground">{thread.snippet}</span>}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <RowMailbox mailboxId={thread.mailboxId} />
        {thread.date && (
          <span className="shrink-0 text-end text-xs text-subtle-foreground tabular-nums">
            {rowTime(thread.date)}
          </span>
        )}
      </span>
    </GridListItem>
  );
}

function RowMailbox({ mailboxId }: { mailboxId: string | undefined }) {
  const mailboxes = useMailboxes().data ?? [];
  const { user } = useMember();
  const mailbox = mailboxes.find((box) => box.id === mailboxId);
  if (!mailbox || mailboxes.length < 2) return null;
  const name = mailboxName(mailbox, user.name || user.email);
  return (
    <span
      title={mailbox.address}
      aria-label={`In ${mailbox.address}`}
      className="shrink-0 opacity-70"
    >
      <MailboxAvatar
        mailbox={mailbox}
        name={name}
        className="bg-accent text-foreground outline-0 [--avatar-radius:9999px] [--avatar-size:--spacing(4)]"
      />
    </span>
  );
}

/**
 * A date group's label and how many rows it holds. The hover highlight skips it. 48px, the room
 * above each group; the first is 36px, so it sits close under the list's title.
 */
export function DateHeader(props: { label: string; count: number; first: boolean }) {
  const { label, count } = props;
  return (
    <GridListHeader
      data-fluid-hover-skip
      className={`mx-2.5 flex items-end gap-1.5 px-3 pb-3 text-sm text-muted-foreground md:mx-7 ${props.first ? "h-9" : "h-12"}`}
    >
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
    <div className="px-2.5 pt-2 md:px-7">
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
