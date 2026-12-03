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
import { DRAFTS_PATH, PAGES_HOME, pageIdOf, pagesHomePath } from "@/lib/pages.ts";
import type { StorageTeamspace } from "@/lib/storage-teamspaces.ts";
import { withMailbox } from "@/lib/workspaces.ts";
import { SpacesArea, useSpaceRowMenu } from "../storage/sidebar-menus.tsx";
import { SpaceIcon } from "../storage/space-icons.tsx";
import {
  BrowseTeamspacesDialog,
  NewTeamspaceDialog,
  type SpaceLinks,
} from "../storage/teamspace-dialogs.tsx";
import { PagesNewMenu, useNewPageEntry } from "./new-page.tsx";
import { usePagesSpaceLinks } from "./page-folder.tsx";
import { PageSidebar } from "./page-sidebar.tsx";

/**
 * Pages' sidebar. At home: All Pages, Drafts and the spaces, each of which narrows the home to
 * its pages. On a page: the page's own contents, to-dos and attachments.
 */
export function PagesNav(props: { mailbox: string | undefined }) {
  const { place } = useWorkspacePaths();
  const pageId = pageIdOf(place);
  const home = <PagesHomeNav mailbox={props.mailbox} />;
  return pageId ? (
    <PageSidebar key={pageId} pageId={pageId} mailbox={props.mailbox} fallback={home} />
  ) : (
    home
  );
}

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
  const home = place === PAGES_HOME;
  const links = usePagesSpaceLinks();
  return (
    <SpacesArea onNewSpace={() => setDialog("new")} onBrowse={browse}>
      {dialog === "new" && <NewTeamspaceDialog selfId={self} links={links} onClose={close} />}
      {dialog === "browse" && <BrowseTeamspacesDialog links={links} onClose={close} />}
      <SidebarSection>
        <PagesNewMenu onNewSpace={() => setDialog("new")} />
        <SidebarItem
          href={href(withMailbox(PAGES_HOME, mailbox))}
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
              href={href(withMailbox(pagesHomePath(teamspace.id), mailbox))}
              isCurrent={home && space === teamspace.id}
              links={links}
            />
          ))}
        </SidebarSection>
      )}
    </SpacesArea>
  );
}

function SpaceRow(props: {
  teamspace: StorageTeamspace;
  href: string;
  isCurrent: boolean;
  links: SpaceLinks;
}) {
  const { teamspace } = props;
  const menu = useSpaceRowMenu(teamspace.id, {
    make: [useNewPageEntry({ teamspaceId: teamspace.id })],
    here: props.isCurrent,
    links: props.links,
  });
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
