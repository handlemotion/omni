import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import {
  IconFileEditFilled,
  IconFileTextFilled,
  IconUsersFilled,
} from "@/components/icons/central";
import { SidebarItem, SidebarLabel, SidebarSection } from "@/components/ui/sidebar";
import { useMember } from "@/hooks/use-session.ts";
import { useTeamspaces } from "@/hooks/use-storage.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { pagePath } from "@/lib/storage.ts";
import type { StorageTeamspace } from "@/lib/storage-teamspaces.ts";
import { DRAFTS_PATH, NewMenu } from "../storage/new-menu.tsx";
import { SpacesArea, useDriveRowMenu } from "../storage/sidebar-menus.tsx";
import { SpaceIcon } from "../storage/space-icons.tsx";
import { BrowseTeamspacesDialog, NewTeamspaceDialog } from "../storage/teamspace-dialogs.tsx";
import { homePath, PageSidebar } from "./page-sidebar.tsx";

function openPageOf(place: string) {
  const [, module, kind, first, second] = place.split("/");
  if (module !== "pages") return undefined;
  const id = kind === "t" ? second : kind === "my" || kind === "shared" ? first : undefined;
  return id ? decodeURIComponent(id) : undefined;
}

/**
 * Pages' sidebar. At home: All Pages, Drafts and the spaces, each of which narrows the home to
 * its pages. On a page: the page's own contents, to-dos and attachments.
 */
export function PagesNav(props: { mailbox: string | undefined }) {
  const { place } = useWorkspacePaths();
  const pageId = openPageOf(place);
  const home = <PagesHomeNav mailbox={props.mailbox} />;
  return pageId ? (
    <PageSidebar key={pageId} pageId={pageId} mailbox={props.mailbox} fallback={home} />
  ) : (
    home
  );
}

const withMailbox = (path: string, mailbox: string | undefined, join = "?") =>
  mailbox ? `${path}${join}mailbox=${encodeURIComponent(mailbox)}` : path;

function PagesHomeNav(props: { mailbox: string | undefined }) {
  const { mailbox } = props;
  const { teamspaces } = useTeamspaces();
  const self = useMember().member.id;
  const { href, place } = useWorkspacePaths();
  const space = useSearch({
    strict: false,
    select: (search) => (search as { space?: string }).space,
  });
  const [dialog, setDialog] = useState<"new" | "browse" | null>(null);
  const joined = teamspaces.filter((teamspace) => teamspace.role !== null);
  const browse = joined.length < teamspaces.length ? () => setDialog("browse") : undefined;
  const close = () => setDialog(null);
  const home = place === "/pages";
  return (
    <SpacesArea onNewSpace={() => setDialog("new")} onBrowse={browse}>
      {dialog === "new" && <NewTeamspaceDialog selfId={self} onClose={close} />}
      {dialog === "browse" && <BrowseTeamspacesDialog onClose={close} />}
      <SidebarSection>
        <NewMenu onNewSpace={() => setDialog("new")} pages />
        <SidebarItem
          href={href(withMailbox("/pages", mailbox))}
          isCurrent={home && !joined.some((each) => each.id === space)}
          tooltip="All Pages"
        >
          <IconFileTextFilled className="size-icon" />
          <SidebarLabel>All Pages</SidebarLabel>
        </SidebarItem>
        <SidebarItem
          href={href(withMailbox(DRAFTS_PATH, mailbox))}
          isCurrent={place === DRAFTS_PATH}
          tooltip="Drafts"
        >
          <IconFileEditFilled className="size-icon" />
          <SidebarLabel>Drafts</SidebarLabel>
        </SidebarItem>
        {browse && (
          <SidebarItem onPress={browse} tooltip="Browse spaces">
            <IconUsersFilled className="size-icon" />
            <SidebarLabel>Browse spaces</SidebarLabel>
          </SidebarItem>
        )}
      </SidebarSection>
      {joined.length > 0 && (
        <SidebarSection label="Spaces">
          {joined.map((teamspace) => (
            <SpaceRow
              key={teamspace.id}
              teamspace={teamspace}
              href={href(withMailbox(homePath(teamspace.id), mailbox, "&"))}
              isCurrent={home && space === teamspace.id}
            />
          ))}
        </SidebarSection>
      )}
    </SpacesArea>
  );
}

function SpaceRow(props: { teamspace: StorageTeamspace; href: string; isCurrent: boolean }) {
  const { teamspace } = props;
  const drive = { teamspaceId: teamspace.id };
  const menu = useDriveRowMenu(drive, pagePath(drive), undefined, true);
  return (
    <div {...menu.props}>
      {menu.dialogs}
      <SidebarItem href={props.href} isCurrent={props.isCurrent} tooltip={teamspace.name}>
        <SpaceIcon teamspace={teamspace} className="size-icon" />
        <SidebarLabel>{teamspace.name}</SidebarLabel>
      </SidebarItem>
    </div>
  );
}
