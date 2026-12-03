import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { DRAFTS_PATH, PAGES_HOME, pagesHomePath } from "@/lib/pages.ts";
import type { DriveRoot } from "@/lib/storage.ts";
import { Button } from "@/components/ui/button";
import { FolderScreen } from "../storage/file-list.tsx";
import { NoTeamspaces } from "../storage/no-spaces.tsx";
import type { SpaceLinks } from "../storage/teamspace-dialogs.tsx";
import { useCreatePage } from "./new-page.tsx";

/** Pages opens a space on its pages on the home, and goes home when the space on screen is deleted. */
export function usePagesSpaceLinks() {
  const links = useStorageLinks();
  return {
    open: (teamspaceId) => links.at(pagesHomePath(teamspaceId)),
    home: links.at(PAGES_HOME),
  } satisfies SpaceLinks;
}

/** A page above its attachments, or a folder filed under a page, as Pages shows it. */
export function PageFolder(props: { drive: DriveRoot; folderId: string }) {
  const links = useStorageLinks();
  return (
    <FolderScreen
      {...props}
      folderHref={links.page}
      draftsHref={() => links.at(DRAFTS_PATH)}
      allowNewPage
      home={links.at(PAGES_HOME)}
    />
  );
}

/** The member's private Drafts: the pages in it. */
export function PagesDrafts(props: { folderId: string }) {
  const links = useStorageLinks();
  return (
    <FolderScreen
      drive={PERSONAL}
      folderId={props.folderId}
      type="page"
      folderHref={links.page}
      draftsHref={() => links.at(DRAFTS_PATH)}
      allowNewPage
      home={links.at(PAGES_HOME)}
    />
  );
}

const PERSONAL = { space: "personal" } as const;

/** `/pages` with no space: the way to make one, and New Page into Drafts meanwhile. */
export function PagesNoSpaces() {
  const page = useCreatePage();
  return (
    <NoTeamspaces
      title="Pages"
      links={usePagesSpaceLinks()}
      actions={
        <Button size="sm" isPending={page.pending} onPress={() => void page.create()}>
          New Page
        </Button>
      }
    />
  );
}
