import { formatBytes } from "@omni/client";
import { useState, type ReactNode } from "react";
import {
  IconClock3Filled,
  IconFolderSharedFilled,
  IconHomeFilled,
  IconPlus,
  IconSearchFilled,
  IconStorageFilled,
  IconTrashFilled,
  IconUsersFilled,
} from "@/components/icons/central";
import { EmptyState } from "@/components/empty/empty-state";
import { Button } from "@/components/ui/button";
import { useMember } from "@/hooks/use-session.ts";
import { openSearch } from "@/components/search/command-menu.tsx";
import { SidebarItem, SidebarLabel, SidebarSection, useSidebar } from "@/components/ui/sidebar";
import { useStorageUsage, useTeamspaces } from "@/hooks/use-storage.ts";
import { storagePath } from "@/lib/storage.ts";
import { FavoritesSection } from "./favorites.tsx";
import { NewMenu, useCreatePage } from "./new-menu.tsx";
import { StorageFrame } from "./storage-frame.tsx";
import { BrowseTeamspacesDialog, NewTeamspaceDialog } from "./teamspace-dialogs.tsx";
import { SpacesArea } from "./sidebar-menus.tsx";
import { SidebarGroup } from "./sidebar-tree.tsx";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";

export const SPACE_LABEL = { personal: "Personal", shared: "Team" } as const;
export const drivePath = storagePath;

function BrowseTeamspacesRow(props: { onPress: () => void }) {
  return (
    <SidebarItem onPress={props.onPress} tooltip="Browse spaces">
      <IconUsersFilled className="size-icon" />
      <SidebarLabel>Browse spaces</SidebarLabel>
    </SidebarItem>
  );
}

/** `/files` with no teamspace: the way to make one. */
export function NoTeamspaces({ pages = false }: { pages?: boolean }) {
  const [open, setOpen] = useState(false);
  const self = useMember().member.id;
  const page = useCreatePage();
  return (
    <StorageFrame
      title={<h1 className="text-md">{pages ? "Pages" : "Drive"}</h1>}
      actions={
        pages && (
          <Button size="sm" isPending={page.pending} onPress={() => void page.create()}>
            New Page
          </Button>
        )
      }
    >
      <div className="flex flex-1 flex-col">
        <EmptyState figure="drawer" title="No spaces yet">
          <Button onPress={() => setOpen(true)}>
            <IconPlus data-slot="icon" />
            New space
          </Button>
        </EmptyState>
      </div>
      {open && <NewTeamspaceDialog selfId={self} onClose={() => setOpen(false)} />}
    </StorageFrame>
  );
}

type Row = {
  label: string;
  path: string;
  icon: ReactNode;
  mobile?: boolean;
  action?: () => void;
  detail?: ReactNode;
};

const PLACES: Row[] = [
  {
    label: "Search",
    path: "search",
    icon: <IconSearchFilled className="size-icon" />,
    mobile: true,
    action: () => openSearch({ q: "", scope: "files" }),
  },
  {
    label: "Home",
    path: "/files/home",
    icon: <IconHomeFilled className="size-icon" />,
  },
  {
    label: "Recents",
    path: "/files/recents",
    icon: <IconClock3Filled className="size-icon" />,
  },
  {
    label: "Shared with me",
    path: "/files/shared-with-me",
    icon: <IconFolderSharedFilled className="size-icon" />,
  },
];

function useKeeping() {
  const usage = useStorageUsage().data;
  return [
    {
      label: "Trash",
      path: "/files/trash",
      icon: <IconTrashFilled className="size-icon" />,
    },
    {
      label: "Storage",
      path: "/files/storage",
      icon: <IconStorageFilled className="size-icon" />,
      detail: usage && formatBytes(usage.usedBytes),
    },
  ] satisfies Row[];
}

/** A nav link that keeps showing `mailbox`, the switcher's choice, for the way back to mail. */
export function StorageNav({ mailbox }: { mailbox: string | undefined }) {
  const { teamspaces } = useTeamspaces();
  const self = useMember().member.id;
  const [dialog, setDialog] = useState<"new" | "browse" | null>(null);
  const newSpace = () => setDialog("new");
  const browse = teamspaces.some((teamspace) => teamspace.role === null)
    ? () => setDialog("browse")
    : undefined;
  const close = () => setDialog(null);
  const keeping = useKeeping();
  return (
    <SpacesArea onNewSpace={newSpace} onBrowse={browse}>
      {dialog === "new" && <NewTeamspaceDialog selfId={self} onClose={close} />}
      {dialog === "browse" && <BrowseTeamspacesDialog onClose={close} />}
      <SidebarSection>
        <NewMenu onNewSpace={newSpace} pages={false} />
        <Rows rows={PLACES} mailbox={mailbox} />
        {browse && <BrowseTeamspacesRow onPress={browse} />}
      </SidebarSection>
      <FavoritesSection />
      <div className="flex flex-col gap-1">
        {teamspaces
          .filter((teamspace) => teamspace.role !== null)
          .map((teamspace) => (
            <SidebarGroup
              key={teamspace.id}
              teamspaceId={teamspace.id}
              label={teamspace.name}
              mailbox={mailbox}
            />
          ))}
      </div>
      <SidebarSection>
        <Rows rows={keeping} mailbox={mailbox} />
      </SidebarSection>
    </SpacesArea>
  );
}

function Rows(props: { rows: Row[]; mailbox: string | undefined }) {
  const { place: pathname, href } = useWorkspacePaths();
  const { isMobile } = useSidebar();
  const search = props.mailbox ? `?mailbox=${encodeURIComponent(props.mailbox)}` : "";
  return props.rows
    .filter((row) => !row.mobile || isMobile)
    .map((row) => (
      <SidebarItem
        key={row.path}
        {...(row.action
          ? { onPress: row.action }
          : {
              href: href(row.path + search),
              isCurrent: pathname === row.path || pathname.startsWith(`${row.path}/`),
            })}
        tooltip={row.label}
      >
        {row.icon}
        <SidebarLabel>{row.label}</SidebarLabel>
        {row.detail && (
          <span className="ms-auto shrink-0 text-xs text-subtle-foreground tabular-nums">
            {row.detail}
          </span>
        )}
      </SidebarItem>
    ));
}
