import { useOwnViews } from "@/lib/labels.ts";
import { useMailPageCounts } from "@/lib/mail-counts.ts";
import { MAIL_PAGES } from "@/lib/mail.ts";
import { useMenuPlace, type RootPageId } from "./menu-nav.ts";

export interface RootView {
  id: string;
  page: RootPageId;
  /** One of the member's own views. */
  label?: string;
  title: string;
  count?: string;
}

const viewOf = (page: RootPageId) =>
  ({
    id: page,
    page,
    title: page === "drafts" ? "Drafts" : MAIL_PAGES[page].label,
  }) satisfies RootView;

const PAGES = (
  ["drafts", "unread", "inbox", "needsReply", "awaitingReply", "sent", "spam", "trash"] as const
).map(viewOf);

/**
 * The views the root holds side by side, in order, and which one shows: the mail's pages, the Inbox
 * with two either side of it, then the member's own. A page with no place here shows the Inbox.
 */
export function useRootViews() {
  const { mailPage, label, mailbox } = useMenuPlace();
  const counts = useMailPageCounts(mailbox);
  const own = useOwnViews().data ?? [];
  const views: RootView[] = [
    ...PAGES.map((view) => ({ ...view, count: counts[view.page] })),
    ...own.map((view) => ({
      id: view.id,
      page: "inbox" as const,
      label: view.id,
      title: view.name,
    })),
  ];
  const at = views.findIndex((view) => view.page === mailPage && view.label === label);
  return { views, index: at < 0 ? views.findIndex((view) => view.id === "inbox") : at };
}
