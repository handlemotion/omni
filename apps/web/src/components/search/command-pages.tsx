import type { ReactNode } from "react";
import { IconArchive, IconMail } from "@/components/icons/central";
import {
  IconBubble,
  IconBubbleAnnotation,
  IconInbox,
  IconPaperPlane,
  IconTrash,
  IconWarning,
  IconWrite,
} from "@/components/icons/sidebar";
import type { ShortcutId } from "@/lib/shortcuts.ts";

export interface Page {
  id: string;
  title: string;
  icon: ReactNode;
  href: string;
  /** The go-to keys that open it, shown on the row and run instead of `href`. */
  shortcut?: ShortcutId;
}

export const MAIL_PAGES: Page[] = [
  { id: "inbox", title: "Inbox", icon: <IconInbox />, href: "/mail/inbox", shortcut: "goInbox" },
  { id: "unread", title: "Unread", icon: <IconMail />, href: "/mail/inbox?unread=true" },
  {
    id: "needs-reply",
    title: "Needs reply",
    icon: <IconBubble />,
    href: "/mail/inbox?lane=needs_reply",
  },
  {
    id: "awaiting-reply",
    title: "Awaiting reply",
    icon: <IconBubbleAnnotation />,
    href: "/mail/inbox?lane=waiting_on_them",
  },
  { id: "drafts", title: "Drafts", icon: <IconWrite />, href: "/mail/drafts" },
  { id: "sent", title: "Sent", icon: <IconPaperPlane />, href: "/mail/sent" },
  { id: "archive", title: "Archive", icon: <IconArchive />, href: "/mail/archive" },
  { id: "mail-trash", title: "Trash", icon: <IconTrash />, href: "/mail/trash" },
  { id: "spam", title: "Spam", icon: <IconWarning />, href: "/mail/spam" },
];
