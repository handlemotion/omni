import { useLocation, useSearch } from "@tanstack/react-router";
import { lazy, type ReactNode } from "react";
import {
  IconClockFilled,
  IconDraftFilled,
  IconInboxFilled,
  IconMailFilled,
  IconSendFilled,
  IconTrashFilled,
  IconTriangleAlertFilled,
} from "@/components/icons/central";
import { HelpdeskItems } from "./helpdesk-nav";
import { MailboxSwitcher } from "./mailbox-switcher";
import { MailNavMenu } from "./mail-nav-menu";
import { ModuleNav } from "./module-nav";
import { RailSidebar } from "./module-rail";
import { WorkspaceSwitcher } from "./module-switcher";
import { CountBadge } from "./count-badge";
import { NotificationsButton } from "./notifications";
import { UpdateRow } from "./update-row";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarItem,
  SidebarLabel,
  SidebarDisclosure,
  SidebarDisclosurePanel,
  SidebarDisclosureTrigger,
  SidebarSection,
  useSidebar,
} from "@/components/ui/sidebar";
import { useCounts } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useWorkspaceSlug, useWorkspaces } from "@/hooks/use-workspaces.ts";
import { workspaceHref } from "@/lib/workspaces.ts";

const CalendarNav = lazy(() =>
  import("@/components/calendar/calendar-nav").then((m) => ({ default: m.CalendarNav })),
);
const MeetingsNav = lazy(() =>
  import("@/components/meetings/meetings-nav").then((m) => ({ default: m.MeetingsNav })),
);
const PagesNav = lazy(() =>
  import("@/components/pages/pages-nav").then((m) => ({ default: m.PagesNav })),
);
const StorageNav = lazy(() =>
  import("@/components/storage/storage-nav").then((m) => ({ default: m.StorageNav })),
);

interface NavItem {
  label: string;
  icon: ReactNode;
  href?: string;
  current?: { path: string; exact?: boolean };
  unread?: boolean;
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
];

const more: NavItem[] = [
  {
    label: "All mail",
    icon: <IconMailFilled className="size-icon" />,
    href: "/mail/all",
    current: { path: "/mail/all" },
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

type View = { view?: string };

const mailboxOf = (search: object) => (search as { mailbox?: string }).mailbox;

export function AppSidebar() {
  const mailbox = useSearch({ strict: false, select: mailboxOf });
  const { isMobile } = useSidebar();
  const pages = {
    mail: <MailNav mailbox={mailbox} />,
    files: <StorageNav mailbox={mailbox} />,
    pages: <PagesNav mailbox={mailbox} />,
    calendar: <CalendarNav />,
    meetings: <MeetingsNav />,
  };
  if (!isMobile) {
    return (
      <RailSidebar>
        <ModuleNav pages={pages} />
      </RailSidebar>
    );
  }
  return (
    <Sidebar closeButton={false}>
      <SidebarContent className="*:shrink-0">
        <WorkspaceSwitcher end={<NotificationsButton />} />
        <ModuleNav pages={pages} />
      </SidebarContent>

      <SidebarFooter className="flex-col items-stretch gap-2">
        <UpdateRow />
      </SidebarFooter>
    </Sidebar>
  );
}

function MailNav({ mailbox }: { mailbox: string | undefined }) {
  const pathname = useLocation({ select: (location) => location.pathname });
  const inMore = more.some((item) => item.current && pathname.includes(item.current.path));
  return (
    <MailNavMenu>
      <SidebarSection>
        <MailboxSwitcher />
        <MailItems mailbox={mailbox} />
      </SidebarSection>
      <SidebarDisclosure defaultExpanded={inMore}>
        <SidebarDisclosureTrigger>More</SidebarDisclosureTrigger>
        <SidebarDisclosurePanel>
          <Items items={more} mailbox={mailbox} />
        </SidebarDisclosurePanel>
      </SidebarDisclosure>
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

function Items({ items, mailbox }: { items: NavItem[]; mailbox: string | undefined }) {
  const workspace = useWorkspaceSlug();
  const pathname = useLocation({ select: (location) => location.pathname });
  const view = useSearch({ strict: false, select: (search) => (search as View).view });
  const isCurrent = ({ current }: NavItem) => {
    if (!current) return false;
    const path = workspaceHref(workspace, current.path);
    return !view && (current.exact ? pathname === path : pathname.startsWith(path));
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
  return <CountBadge count={unread} className="ms-auto -me-px" />;
}
