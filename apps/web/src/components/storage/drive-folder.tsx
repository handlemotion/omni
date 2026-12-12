import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import { DRIVE_HOME } from "./drive-links.ts";
import { FolderScreen, type Folder } from "./file-list.tsx";

/** Drive's folder screen: a space's or a folder's files, folders and pages, or a page's. */
export function DriveFolder(props: Folder) {
  const links = useStorageLinks();
  return (
    <FolderScreen
      {...props}
      folderHref={links.folder}
      draftsHref={(id) => links.folder({ space: "personal" }, id)}
      home={links.at(DRIVE_HOME)}
    />
  );
}
