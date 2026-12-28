import { useLocation, useSearch } from "@tanstack/react-router";
import type { ComponentType } from "react";
import {
  IconBox2AltFill,
  IconBubble6,
  IconCircleAlert,
  IconCursor,
  IconEmail2Unread,
  IconNote2,
  IconTag,
} from "@/components/icons/central";
import { IconBubbleTime } from "@/components/icons/sidebar";
import { labelGlyph } from "@/components/inbox/label-icon";
import { useShownCounts } from "@/hooks/use-accounts.ts";
import { useLabels } from "@/hooks/use-labels.ts";
import type { MailLabel } from "@/lib/types.ts";
import { placeInWorkspace, under } from "@/lib/workspaces.ts";

export interface View {
  id: string;
  name: string;
  place: string;
  icon: ComponentType<{ className?: string; "data-slot"?: string }>;
  count?: number;
  label?: MailLabel;
}

const PLACES: View[] = [
  { id: "drafts", name: "Drafts", place: "/mail/drafts", icon: IconNote2 },
  { id: "sent", name: "Sent", place: "/mail/sent", icon: IconCursor },
  { id: "spam", name: "Spam", place: "/mail/spam", icon: IconCircleAlert },
];

const LANE_ICONS: Partial<Record<string, View["icon"]>> = {
  needs_reply: IconBubble6,
  waiting_on_them: IconBubbleTime,
};

function useCurrentView() {
  const here = useLocation({ select: (location) => placeInWorkspace(location.pathname) });
  const { lane, label, unread } = useSearch({ strict: false }) as {
    lane?: string;
    label?: string;
    unread?: true;
  };
  if (under(here, "/mail/inbox")) return label ?? lane ?? (unread ? "unread" : "inbox");
  return PLACES.find((view) => under(here, view.place))?.id;
}

/**
 * Mail's `views` (the Inbox, its unread mail, its AI labels, Drafts, Sent and Spam), the member's
 * `own`, and the id of the one on screen. Archive and Trash have no row: ⌘K opens them.
 */
export function useMailViews() {
  const labels = useLabels().data ?? [];
  const counts = useShownCounts();
  const current = useCurrentView();
  const total = (of: (count: (typeof counts)[number]) => number | undefined) =>
    counts.reduce((sum, count) => sum + (of(count) ?? 0), 0);
  const views: View[] = [
    { id: "inbox", name: "Inbox", place: "/mail/inbox", icon: IconBox2AltFill },
    {
      id: "unread",
      name: "Unread",
      place: "/mail/inbox?unread=true",
      icon: IconEmail2Unread,
      count: total((count) => count.unread),
    },
  ];
  for (const label of labels) {
    if (label.kind !== "ai") continue;
    views.push({
      id: label.id,
      name: label.name,
      place: `/mail/inbox?lane=${label.id}`,
      icon: LANE_ICONS[label.id] ?? IconTag,
      count: total((count) => count.lanes[label.id as keyof typeof count.lanes]),
    });
  }
  views.push(...PLACES);
  const own: View[] = [];
  for (const label of labels) {
    if (label.kind === "ai") continue;
    own.push({
      id: label.id,
      name: label.name,
      place: `/mail/inbox?label=${label.id}`,
      icon: labelGlyph(label),
      label,
    });
  }
  return { views, own, current };
}
