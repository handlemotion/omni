import type { DriveNode } from "@omni/client";
import { useQuery } from "@tanstack/react-query";
import { sessionHeaders } from "./api.ts";
import { config } from "./config.ts";
import { keys } from "./query-keys.ts";

/** Which bytes a thumbnail shows: a new version of the file is a new picture. */
export const versionOf = (node: DriveNode) => String(node.contentVersion ?? node.updatedAt);

/** A small WebP of an image file, no wider or taller than 256, named by its version. */
export const thumbnailUrl = (node: DriveNode) =>
  `${config.apiUrl}/api/storage/files/${encodeURIComponent(node.id)}/thumbnail?size=256${
    node.contentVersion === undefined ? "" : `&v=${node.contentVersion}`
  }`;

/** The session and workspace headers a native view sends with `thumbnailUrl`. */
export const useStorageHeaders = () =>
  useQuery({ queryKey: keys.storageHeaders(), queryFn: () => sessionHeaders(), staleTime: 60_000 });
