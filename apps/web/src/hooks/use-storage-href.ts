import { useParams, useSearch } from "@tanstack/react-router";
import { useMemo } from "react";
import { pagePath, storagePath, type DriveRoot, type StorageSpace } from "@/lib/storage.ts";
import { workspaceHref } from "@/lib/workspaces.ts";

/** A link inside Storage, keeping the mailbox the switcher shows for the way back to mail. */
export function useStorageHref(pages = false) {
  const href = useOptionalStorageHref(pages);
  if (!href) throw new Error("useStorageHref outside a workspace route");
  return href;
}

/** Where a space or folder opens in this workspace; null on a page outside one (a shared link). */
export function useOptionalStorageHref(pages = false) {
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const { workspace } = useParams({ strict: false }) as { workspace?: string };
  const path = pages ? pagePath : storagePath;
  return useMemo(
    () =>
      workspace
        ? (drive: StorageSpace | DriveRoot, folderId?: string) =>
            workspaceHref(
              workspace,
              `${path(typeof drive === "string" ? { space: drive } : drive, folderId)}${mailbox ? `?mailbox=${encodeURIComponent(mailbox)}` : ""}`,
            )
        : null,
    [mailbox, path, workspace],
  );
}
