import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DOC_TYPE } from "@omni/docs/file";
import { storageNodeChanged } from "@/lib/storage-cache.ts";
import type { StorageNode, StoragePlace } from "@/lib/storage.ts";
import { uploadFile } from "@/lib/storage-upload.ts";
import { identityChecks, identityOf } from "@/lib/storage-uploads.ts";

/** The name a new doc gets; the server numbers it when the folder has one already. */
export const NEW_DOC_NAME = "Untitled";

/** Makes an empty Wok doc in `place` (or the place `mutate` names), and hands it to `onMade`. */
export function useNewDoc(
  place: StoragePlace,
  shareId: string | undefined,
  onMade: (node: StorageNode) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (at?: StoragePlace) => {
      const signal = new AbortController().signal;
      return uploadFile({
        file: new File([""], NEW_DOC_NAME, { type: DOC_TYPE }),
        place: at ?? place,
        pageAttachment: true,
        shareId,
        signal,
        onOpened: () => {},
        onProgress: () => {},
        ...identityChecks(client, shareId, identityOf(client, shareId), signal),
      });
    },
    onSuccess: (node) => {
      void storageNodeChanged(client, node);
      onMade(node);
    },
  });
}
