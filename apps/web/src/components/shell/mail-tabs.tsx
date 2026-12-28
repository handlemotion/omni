import { useLocation, useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  IconArchive,
  IconCircleAlert,
  IconEllipsis,
  IconPlus,
  IconTrash,
} from "@/components/icons/central";
import { LabelDialogs, useOpenLabelMenu, type LabelDialog } from "@/components/inbox/label-menu";
import { Button } from "@/components/ui/button";
import { Link } from "@/components/ui/link";
import { Menu, MenuItem, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useShownCounts } from "@/hooks/use-accounts.ts";
import { useLabels } from "@/hooks/use-labels.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import type { MailLabel } from "@/lib/types.ts";
import { placeInWorkspace, under, workspaceHref } from "@/lib/workspaces.ts";

interface View {
  id: string;
  name: string;
  place: string;
  count?: number;
  label?: MailLabel;
}

const PLACES: View[] = [
  { id: "drafts", name: "Drafts", place: "/mail/drafts" },
  { id: "sent", name: "Sent", place: "/mail/sent" },
];

const MORE = [
  { id: "archive", name: "Archive", place: "/mail/archive", icon: IconArchive },
  { id: "spam", name: "Spam", place: "/mail/spam", icon: IconCircleAlert },
  { id: "trash", name: "Trash", place: "/mail/trash", icon: IconTrash },
];

function useCurrentView() {
  const place = useLocation({ select: (location) => placeInWorkspace(location.pathname) });
  const { lane, label, unread } = useSearch({ strict: false }) as {
    lane?: string;
    label?: string;
    unread?: true;
  };
  if (under(place, "/mail/inbox")) return label ?? lane ?? (unread ? "unread" : "inbox");
  return [...PLACES, ...MORE].find((view) => under(place, view.place))?.id;
}

function useViews() {
  const labels = useLabels().data ?? [];
  const counts = useShownCounts();
  const total = (of: (count: (typeof counts)[number]) => number | undefined) =>
    counts.reduce((sum, count) => sum + (of(count) ?? 0), 0);
  const views: View[] = [
    { id: "inbox", name: "Inbox", place: "/mail/inbox" },
    {
      id: "unread",
      name: "Unread",
      place: "/mail/inbox?unread=true",
      count: total((count) => count.unread),
    },
  ];
  for (const label of labels) {
    if (label.kind !== "ai") continue;
    views.push({
      id: label.id,
      name: label.name,
      place: `/mail/inbox?lane=${label.id}`,
      count: total((count) => count.lanes[label.id as keyof typeof count.lanes]),
    });
  }
  views.push(...PLACES);
  for (const label of labels) {
    if (label.kind === "ai") continue;
    views.push({ id: label.id, name: label.name, place: `/mail/inbox?label=${label.id}`, label });
  }
  return views;
}

/**
 * Mail's views as tabs in the top bar: the Inbox, its unread mail, its AI labels, Drafts, Sent and the member's own
 * labels, scrolling sideways when they don't fit; then the lists opened less often, behind "⋯"
 * (the one on screen gets a tab of its own), and a new view.
 */
export function MailTabs() {
  const workspace = useWorkspaceSlug();
  const navigate = useNavigate();
  const current = useCurrentView();
  const [dialog, setDialog] = useState<LabelDialog | null>(null);
  const openLabelMenu = useOpenLabelMenu(setDialog);
  const views: View[] = [...useViews(), ...MORE.filter((view) => view.id === current)];
  const strip = useRef<HTMLDivElement>(null);
  const shown = views.some((view) => view.id === current);
  useEffect(() => {
    if (!shown) return;
    strip.current
      ?.querySelector("[aria-current=page]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current, shown]);
  return (
    <nav aria-label="Mail" className="flex min-w-0 items-center gap-0.5">
      <div
        ref={strip}
        className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain"
        onWheel={(event) => {
          if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {views.map((view) => {
          const isCurrent = view.id === current;
          const { label } = view;
          return (
            <div
              key={view.id}
              onContextMenu={label ? (event) => openLabelMenu(event, label) : undefined}
              className={`flex shrink-0 items-center rounded-full ${isCurrent ? "bg-accent" : "hover:bg-hover"}`}
            >
              <Link
                href={workspaceHref(workspace, view.place)}
                aria-current={isCurrent ? "page" : undefined}
                className="flex h-8 max-w-48 items-center gap-1.5 rounded-full px-3 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-offset-[-2px] aria-[current=page]:text-foreground"
              >
                <span className="truncate">{view.name}</span>
                {!!view.count && (
                  <span className="text-subtle-foreground tabular-nums">
                    {view.count > 99 ? "99+" : view.count}
                  </span>
                )}
              </Link>
            </div>
          );
        })}
      </div>
      <MenuTrigger>
        <Button intent="ghost" size="sq-md" aria-label="More views">
          <IconEllipsis />
        </Button>
        <Menu placement="bottom start" aria-label="More views">
          {MORE.map((view) => (
            <MenuItem
              key={view.id}
              textValue={view.name}
              onAction={() => void navigate({ href: workspaceHref(workspace, view.place) })}
            >
              <view.icon data-slot="icon" />
              <MenuLabel>{view.name}</MenuLabel>
            </MenuItem>
          ))}
        </Menu>
      </MenuTrigger>
      <TooltipTrigger>
        <Button
          intent="ghost"
          size="sq-md"
          aria-label="Add view"
          onPress={() => setDialog({ kind: "new", parentId: null })}
        >
          <IconPlus />
        </Button>
        <Tooltip>Add view</Tooltip>
      </TooltipTrigger>
      <LabelDialogs
        dialog={dialog}
        onClose={() => setDialog(null)}
        onDeleted={(id) => {
          if (id === current) void navigate({ href: workspaceHref(workspace, "/mail/inbox") });
        }}
      />
    </nav>
  );
}
