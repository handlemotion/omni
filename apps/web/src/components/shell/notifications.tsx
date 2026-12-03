import {
  actorName,
  commentTarget,
  notificationParts,
  notificationSubject,
  notificationTitle,
  type Notification,
} from "@omni/client";
import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import { useState, type Key, type ReactNode } from "react";
import { Collection } from "react-aria-components/Collection";
import { GridListLoadMoreItem } from "react-aria-components/GridList";
import { Skeleton, SkeletonBox } from "skullet/react";
import { EmptyState } from "@/components/empty/empty-state";
import { IconInbox } from "@/components/icons/sidebar";
import {
  IconArrowUpRight,
  IconCheck,
  IconCircleAlert,
  IconClock3,
  IconMail,
  IconMailOpen,
  IconSliders,
} from "@/components/icons/central";
import { Avatar } from "@/components/ui/avatar";
import { Button, PageBarActions } from "@/components/ui/button";
import { contextMenuProps } from "@/components/ui/context-menu";
import { FluidHoverHighlight } from "@/components/ui/fluid-hover-highlight";
import { GridList, GridListItem } from "@/components/ui/grid-list";
import { useSidebar } from "@/components/ui/sidebar";
import { Tab, TabList, TabPanel, Tabs } from "@/components/ui/tabs";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useFluidHoverList } from "@/hooks/use-fluid-hover-list";
import { useMarkNotificationsRead, useNotifications } from "@/hooks/use-notifications.ts";
import { useOpenSettings } from "@/hooks/use-settings.ts";
import { useFilePlace } from "@/hooks/use-storage.ts";
import { driveOf } from "@/lib/storage.ts";
import { useOptionalStorageHref } from "@/components/storage/file-list";
import { pictureUrl } from "@/lib/urls.ts";
import { Heading } from "@/components/ui/heading";
import { CountBadge } from "./count-badge";
import { PageNav } from "./page-nav";
import { shellPlaceOf } from "./shell-tabs";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { rowTime } from "@/lib/dates.ts";

/**
 * Notifications, drawn as an inbox: opens their page in the tab in front, and wears your unread
 * count.
 */
export function NotificationsButton() {
  const { unread } = useNotifications();
  const { isMobile, setIsOpenOnMobile } = useSidebar();
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  const here = useLocation({ select: (location) => shellPlaceOf(location.pathname) });
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        aria-current={here === "notifications" ? "page" : undefined}
        onPress={() => {
          if (isMobile) setIsOpenOnMobile(false);
          void navigate({ to: "/$workspace/notifications", params: { workspace } });
        }}
        className="relative"
      >
        <IconInbox />
        <CountBadge count={unread} className="pointer-events-none absolute -end-2 -top-2" />
      </Button>
      <Tooltip>Notifications</Tooltip>
    </TooltipTrigger>
  );
}

type View = "all" | "unread";

/** Notifications as a page: its header (Mark all read, settings), then All or Unread. */
export function NotificationsPage() {
  const { unread } = useNotifications();
  const markRead = useMarkNotificationsRead();
  const openSettings = useOpenSettings();
  const [view, setView] = useState<View>("all");
  return (
    <section aria-label="Notifications" className="flex h-svh min-h-0 flex-col md:h-full">
      <header className="flex h-bar shrink-0 items-center gap-2 ps-4 pe-2">
        <PageNav />
        <Heading level={1} className="min-w-0 flex-1 truncate text-md">
          Notifications
        </Heading>
        <div className="flex items-center gap-1.5">
          <PageBarActions>
            <HeaderAction
              label="Mark all read"
              isDisabled={unread === 0}
              onPress={() => markRead.mutate({})}
            >
              <IconMailOpen />
            </HeaderAction>
            <HeaderAction
              label="Notification settings"
              onPress={() => openSettings("notifications")}
            >
              <IconSliders />
            </HeaderAction>
          </PageBarActions>
        </div>
      </header>
      <Tabs
        selectedKey={view}
        onSelectionChange={(key: Key) => setView(key as View)}
        className="min-h-0 w-full flex-1 gap-0"
      >
        <TabList
          aria-label="Show"
          className="-mt-0.5 shrink-0 px-5 [--tab-list-pb:--spacing(2)] [--tab-list-tab-y:--spacing(0.5)]"
        >
          <Tab id="all">All</Tab>
          <Tab id="unread" className="gap-1.5">
            Unread
            <CountBadge count={unread} />
          </Tab>
        </TabList>
        <TabPanel id="all" className="flex min-h-0 flex-col">
          <NotificationList unread={false} />
        </TabPanel>
        <TabPanel id="unread" className="flex min-h-0 flex-col">
          <NotificationList unread />
        </TabPanel>
      </Tabs>
    </section>
  );
}

function HeaderAction(props: {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="outline"
        size="sq-sm"
        aria-label={props.label}
        isDisabled={props.isDisabled}
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}

function NotificationList({ unread }: { unread: boolean }) {
  const { notifications, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useNotifications({ unread });
  const markRead = useMarkNotificationsRead();
  const router = useRouter();
  const workspace = useWorkspaceSlug();
  const openSettings = useOpenSettings();
  const filePlace = useFilePlace();
  const storageHref = useOptionalStorageHref();
  const hover = useFluidHoverList({
    itemSelector: "[role='row']",
    highlightedSelector: "[data-focus-visible]",
  });

  const openOne = (n: Notification) => {
    if (!n.readAt) markRead.mutate({ ids: [n.id] });
    const comment = commentTarget(n);
    if (comment) {
      void filePlace(comment.nodeId).then((now) => {
        if (!storageHref) return;
        const { space, teamspaceId, folderId } = now ?? comment;
        const folder = storageHref(driveOf({ space, teamspaceId }), folderId ?? undefined);
        const href = `${folder}${folder.includes("?") ? "&" : "?"}comments=${encodeURIComponent(comment.nodeId)}`;
        return router.navigate({ href });
      });
      return;
    }
    const threadId = n.threadId;
    if (!threadId) {
      if (n.kind === "member_joined") openSettings("people");
      return;
    }
    void (n.mailboxId
      ? router.navigate({
          to: "/$workspace/mail/inbox/$threadId",
          params: { workspace, threadId },
          search: { mailbox: n.mailboxId, view: "all" },
        })
      : router.navigate({ to: "/$workspace/mail/all/$threadId", params: { workspace, threadId } }));
  };

  if (isPending) {
    return (
      <Skeleton
        loading
        label="Loading notifications"
        skeleton={<RowBones />}
        className="min-h-0 flex-1 overflow-hidden"
      >
        {null}
      </Skeleton>
    );
  }
  if (notifications.length === 0) {
    return (
      <EmptyState
        figure="drawer"
        title="No notifications"
        description="Your inbox looks very clean today"
      />
    );
  }
  const menu = contextMenuProps((target) => {
    const key = target.closest("[data-key]")?.getAttribute("data-key");
    const n = notifications.find((x) => x.id === key);
    if (!n) return null;
    return [
      { icon: IconArrowUpRight, label: "Open", onAction: () => openOne(n) },
      !n.readAt && {
        icon: IconMailOpen,
        label: "Mark read",
        onAction: () => markRead.mutate({ ids: [n.id] }),
      },
      { icon: IconCheck, label: "Mark all read", onAction: () => markRead.mutate({}) },
    ];
  }, "Notification actions");
  return (
    <div
      className="@container relative flex min-h-0 flex-1 flex-col"
      {...hover.containerProps}
      {...menu}
    >
      <FluidHoverHighlight {...hover.highlightProps} />
      <GridList
        aria-label={unread ? "Unread notifications" : "Notifications"}
        className="min-h-0 flex-1 overflow-y-auto overscroll-none bg-transparent"
        selectionMode="none"
        onAction={(key) => {
          const n = notifications.find((x) => x.id === key);
          if (n) openOne(n);
        }}
      >
        <Collection items={notifications}>{(n) => <NotificationRow notification={n} />}</Collection>
        <GridListLoadMoreItem
          onLoadMore={hasNextPage ? () => void fetchNextPage() : undefined}
          isLoading={isFetchingNextPage}
          scrollOffset={3}
        />
      </GridList>
    </div>
  );
}

function NotificationRow({ notification: n }: { notification: Notification }) {
  const unread = !n.readAt;
  const { actor, action } = notificationParts(n);
  const subject = notificationSubject(n);
  return (
    <GridListItem
      id={n.id}
      textValue={notificationTitle(n)}
      className="items-center gap-3 border-b p-5"
    >
      <Lead notification={n} />
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm">
            {actor && (
              <span className={unread ? "text-foreground" : "text-muted-foreground"}>{actor} </span>
            )}
            <span className={!actor && unread ? "text-foreground" : "text-muted-foreground"}>
              {action}
            </span>
          </span>
          {unread && (
            <span aria-label="Unread" className="size-2 shrink-0 rounded-full bg-primary" />
          )}
          <time
            dateTime={n.createdAt}
            className="shrink-0 text-xs text-subtle-foreground tabular-nums"
          >
            {rowTime(n.createdAt)}
          </time>
        </span>
        {subject && <span className="truncate text-sm text-subtle-foreground">{subject}</span>}
      </span>
    </GridListItem>
  );
}

const AVATAR =
  "shrink-0 bg-accent text-foreground outline-0 mix-blend-multiply [--avatar-radius:var(--radius-lg)] [--avatar-size:--spacing(7)]";

function Lead({ notification: n }: { notification: Notification }) {
  const name = actorName(n);
  if (name) {
    return (
      <Avatar
        isSquare
        src={pictureUrl(n.actor?.image)}
        initials={name.slice(0, 1).toUpperCase()}
        className={AVATAR}
      />
    );
  }
  const Glyph =
    n.kind === "sla_breached" ? IconCircleAlert : n.kind === "sla_at_risk" ? IconClock3 : IconMail;
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground mix-blend-multiply">
      <Glyph aria-hidden className="size-icon" />
    </span>
  );
}

function RowBones() {
  return Array.from({ length: 12 }, (_, i) => (
    <div key={i} className="flex items-center gap-3 border-b p-5">
      <SkeletonBox width={28} height={28} radius="var(--radius-lg)" />
      <span className="flex min-w-0 flex-1 flex-col gap-2">
        <SkeletonBox width={`${55 + ((i * 23) % 35)}%`} height={10} />
        <SkeletonBox width={`${35 + ((i * 17) % 30)}%`} height={8} />
      </span>
    </div>
  ));
}
