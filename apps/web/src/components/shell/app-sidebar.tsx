import { useLocation, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  IconBubbleDotsFilled,
  IconBubbleFilled,
  IconClockFilled,
  IconDraftFilled,
  IconInboxFilled,
  IconMailFilled,
  IconSendFilled,
  IconTrashFilled,
  IconTriangleAlertFilled,
} from "@/components/icons/central";
import { CalendarNav } from "@/components/calendar/calendar-nav";
import { MeetingsNav } from "@/components/meetings/meetings-nav";
import { CrmNav } from "@/components/crm/crm-nav";
import { StorageNav } from "@/components/storage/storage-nav";
import { HelpdeskItems } from "./helpdesk-nav";
import { MailboxSwitcher } from "./mailbox-switcher";
import { MailNavMenu } from "./mail-nav-menu";
import { ModulePager } from "./module-pager";
import { RailSidebar } from "./module-rail";
import { ModuleSwitcher, WorkspaceSwitcher } from "./module-switcher";
import { CountBadge } from "./count-badge";
import { shellPlaceOf } from "./shell-tabs";
import { NotificationsButton } from "./notifications";
import { UpdateRow } from "./update-row";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarItem,
  SidebarLabel,
  SidebarSection,
  useSidebar,
} from "@/components/ui/sidebar";
import { useCounts } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useWorkspaceSlug, useWorkspaces } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";

interface NavItem {
  label: string;
  icon: ReactNode;
  href?: string;
  current?: { path: string; lane?: string; exact?: boolean };
  unread?: boolean;
  lane?: "needs_reply" | "waiting_on_them";
}

const mail: NavItem[] = [
  {
    label: "Inbox",
    icon: <IconInboxFilled className="size-icon" />,
    href: "/mail/inbox",
    current: { path: "/mail/inbox" },
    unread: true,
  },
  {
    label: "Later",
    icon: <IconClockFilled className="size-icon" />,
    href: "/mail/later",
    current: { path: "/mail/later" },
  },
  {
    label: "Needs reply",
    icon: <IconBubbleFilled className="size-icon" />,
    href: "/mail/inbox?lane=needs_reply",
    current: { path: "/mail/inbox", lane: "needs_reply" },
    lane: "needs_reply",
  },
  {
    label: "Awaiting reply",
    icon: <IconBubbleDotsFilled className="size-icon" />,
    href: "/mail/inbox?lane=waiting_on_them",
    current: { path: "/mail/inbox", lane: "waiting_on_them" },
    lane: "waiting_on_them",
  },
];

const folders: NavItem[] = [
  {
    label: "All mail",
    icon: <IconMailFilled className="size-icon" />,
    href: "/mail/all",
    current: { path: "/mail/all" },
  },
  {
    label: "Drafts",
    icon: <IconDraftFilled className="size-icon" />,
    href: "/mail/drafts",
    current: { path: "/mail/drafts" },
  },
  {
    label: "Sent",
    icon: <IconSendFilled className="size-icon" />,
    href: "/mail/sent",
    current: { path: "/mail/sent" },
  },
  {
    label: "Trash",
    icon: <IconTrashFilled className="size-icon" />,
    href: "/mail/trash",
    current: { path: "/mail/trash" },
  },
  {
    label: "Spam",
    icon: <IconTriangleAlertFilled className="size-icon" />,
    href: "/mail/spam",
    current: { path: "/mail/spam" },
  },
];

type Lane = { lane?: string; view?: string };

const mailboxOf = (search: object) => (search as { mailbox?: string }).mailbox;

export function AppSidebar() {
  const mailbox = useSearch({ strict: false, select: mailboxOf });
  const { isMobile } = useSidebar();
  const shellPage = useLocation({ select: (location) => !!shellPlaceOf(location.pathname) });
  const pages = {
    mail: <MailNav mailbox={mailbox} />,
    files: <StorageNav mailbox={mailbox} />,
    pages: <StorageNav mailbox={mailbox} pages />,
    crm: <CrmNav mailbox={mailbox} />,
    calendar: <CalendarNav />,
    meetings: <MeetingsNav />,
  };
  if (!isMobile) {
    return (
      <RailSidebar>
        <div className={shellPage ? "invisible contents" : "contents"}>
          <ModulePager pages={pages} />
        </div>
      </RailSidebar>
    );
  }
  return (
    <Sidebar closeButton={false}>
      <SidebarContent className="*:shrink-0">
        <WorkspaceSwitcher end={<NotificationsButton />} />
        <ModulePager pages={pages} />
      </SidebarContent>

      <SidebarFooter className="flex-col items-stretch gap-2">
        <UpdateRow />
        <ModuleSwitcher />
      </SidebarFooter>
    </Sidebar>
  );
}

function MailNav({ mailbox }: { mailbox: string | undefined }) {
  return (
    <MailNavMenu>
      <SidebarSection>
        <MailboxSwitcher />
        <MailItems mailbox={mailbox} />
      </SidebarSection>
      <Group label="Folders" items={folders} mailbox={mailbox} />
    </MailNavMenu>
  );
}

function MailItems({ mailbox }: { mailbox: string | undefined }) {
  const shown = useShownMailbox();
  return (
    <>
      <Items items={mail} mailbox={mailbox} />
      {shown?.kind === "shared" && <HelpdeskItems mailboxId={shown.id} />}
    </>
  );
}

function useShownMailbox() {
  const { member } = useMember();
  const mailbox = useSearch({ strict: false, select: mailboxOf });
  const boxes =
    useWorkspaces().data?.workspaces.find((w) => w.id === member.orgId)?.mailboxes ?? [];
  return boxes.find((box) => box.id === mailbox);
}

function withMailbox(href: string, mailbox: string | undefined) {
  if (!mailbox) return href;
  return `${href}${href.includes("?") ? "&" : "?"}mailbox=${encodeURIComponent(mailbox)}`;
}

function Group(props: { label: string; items: NavItem[]; mailbox: string | undefined }) {
  return (
    <SidebarSection label={props.label}>
      <Items items={props.items} mailbox={props.mailbox} />
    </SidebarSection>
  );
}

function Items({ items, mailbox }: { items: NavItem[]; mailbox: string | undefined }) {
  const workspace = useWorkspaceSlug();
  const pathname = useLocation({ select: (location) => location.pathname });
  const lane = useSearch({ strict: false, select: (search) => (search as Lane).lane });
  const view = useSearch({ strict: false, select: (search) => (search as Lane).view });
  const isCurrent = ({ current }: NavItem) => {
    if (!current) return false;
    const path = workspaceHref(workspace, current.path);
    return (
      !view &&
      (current.exact ? pathname === path : pathname.startsWith(path)) &&
      lane === current.lane
    );
  };

  return items.map((item) => (
    <SidebarItem
      key={item.label}
      href={item.href && workspaceHref(workspace, withMailbox(item.href, mailbox))}
      isCurrent={isCurrent(item)}
      tooltip={item.label}
    >
      {({ isCollapsed }) => (
        <>
          {item.icon}
          <SidebarLabel>{item.label}</SidebarLabel>
          {item.unread && !isCollapsed && <UnreadCount mailbox={mailbox} />}
          {item.lane && !isCollapsed && <LaneCount lane={item.lane} mailbox={mailbox} />}
        </>
      )}
    </SidebarItem>
  ));
}

function UnreadCount({ mailbox }: { mailbox: string | undefined }) {
  const counts = useCounts().data?.counts ?? [];
  const unread = counts
    .filter((c) => !mailbox || c.mailboxId === mailbox)
    .reduce((sum, c) => sum + c.unread, 0);
  if (!unread) return null;
  return <CountBadge count={unread} className="ms-auto me-0.75" />;
}

function LaneCount({
  lane,
  mailbox,
}: {
  lane: NonNullable<NavItem["lane"]>;
  mailbox: string | undefined;
}) {
  const counts = useCounts().data?.counts ?? [];
  const total = counts
    .filter((c) => !mailbox || c.mailboxId === mailbox)
    .reduce((sum, c) => sum + c.lanes[lane], 0);
  if (!total) return null;
  return (
    <span className="ms-auto me-0.75 text-xs text-muted-foreground tabular-nums">{total}</span>
  );
}
