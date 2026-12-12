import { isOmniDoc } from "@omni/docs/file";
import { useParams, useSearch } from "@tanstack/react-router";
import { useMemo } from "react";
import {
  driveOf,
  drivePath,
  type DriveRoot,
  type StorageNode,
  type StorageSpace,
} from "@/lib/storage.ts";
import { withMailbox, workspaceHref } from "@/lib/workspaces.ts";

type Root = StorageSpace | DriveRoot;
type Placed = Pick<StorageNode, "space" | "teamspaceId" | "parentId">;
type Located = Placed & Pick<StorageNode, "id" | "kind" | "mimeType">;

const rootOf = (drive: Root) => (typeof drive === "string" ? { space: drive } : drive);

/**
 * Where storage opens in this workspace, keeping the mailbox the switcher shows for the way back
 * to mail: a Drive folder, or a page with what is filed under it (`folder`), a node where it
 * lives (`node`: a page or a folder as its own place, a file in its folder previewing it), a
 * file in its folder with `?file=` or `?comments=` on it (`inFolder`), and any other place in
 * the workspace (`at`). Null on a page outside a workspace (a shared link).
 */
export function useOptionalStorageLinks() {
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  const { workspace } = useParams({ strict: false }) as { workspace?: string };
  return useMemo(() => {
    if (!workspace) return null;
    const link = (path: string) => workspaceHref(workspace, withMailbox(path, mailbox));
    const folder = (drive: Root, id?: string) => link(drivePath(rootOf(drive), id));
    const inFolder = (node: Placed, open: "file" | "comments", id: string) => {
      const at = folder(driveOf(node), node.parentId ?? undefined);
      return `${at}${at.includes("?") ? "&" : "?"}${open}=${encodeURIComponent(id)}`;
    };
    const node = (each: Located) =>
      each.kind === "folder" || isOmniDoc(each.mimeType)
        ? folder(driveOf(each), each.id)
        : inFolder(each, "file", each.id);
    return { at: link, folder, node, inFolder };
  }, [mailbox, workspace]);
}

export function useStorageLinks() {
  const links = useOptionalStorageLinks();
  if (!links) throw new Error("useStorageLinks outside a workspace route");
  return links;
}

export type StorageLinks = ReturnType<typeof useStorageLinks>;
