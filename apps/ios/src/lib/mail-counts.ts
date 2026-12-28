import { useQuery } from "@tanstack/react-query";
import { countsQuery, type MailPage } from "./mail.ts";

const shown = (count: number) => (count > 99 ? "99+" : count ? String(count) : undefined);

/** The counts beside Mail's views, in one mailbox or all: Unread's threads and each lane's. */
export function useMailPageCounts(mailboxId: string | undefined) {
  const counts = (useQuery(countsQuery()).data ?? []).filter(
    (c) => !mailboxId || c.mailboxId === mailboxId,
  );
  const sum = (count: (c: (typeof counts)[number]) => number) =>
    shown(counts.reduce((acc, c) => acc + count(c), 0));
  return {
    unread: sum((c) => c.unread),
    needsReply: sum((c) => c.lanes.needs_reply),
    awaitingReply: sum((c) => c.lanes.waiting_on_them),
  } as Partial<Record<MailPage | "drafts", string | undefined>>;
}
