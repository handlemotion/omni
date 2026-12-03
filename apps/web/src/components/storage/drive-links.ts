import { useStorageLinks } from "@/hooks/use-storage-links.ts";
import type { SpaceLinks } from "./teamspace-dialogs.tsx";

/** Drive's home. */
export const DRIVE_HOME = "/files";

/** Drive opens a space on its folders, and goes home when the space on screen is deleted. */
export function useDriveSpaceLinks() {
  const links = useStorageLinks();
  return {
    open: (teamspaceId) => links.folder({ teamspaceId }),
    home: links.at(DRIVE_HOME),
  } satisfies SpaceLinks;
}
