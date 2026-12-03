import { useCallback } from "react";
import { IconStar } from "@/components/icons/central";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { useFavorites, useToggleFavorite } from "@/hooks/use-storage-favorites.ts";
import type { StorageNode } from "@/lib/storage.ts";
import { storageErrorToast } from "./storage-errors.ts";

/** The menu item that adds an item to the member's Favorites, or takes it out. */
export function useFavoriteItem() {
  const { ids } = useFavorites();
  const toggle = useToggleFavorite().mutate;
  return useCallback(
    (node: StorageNode) => {
      const favorite = !ids.has(node.id);
      return {
        icon: IconStar,
        label: favorite ? "Add to Favorites" : "Remove from Favorites",
        onAction: () =>
          toggle(
            { node, favorite },
            {
              onError: (error) =>
                storageErrorToast(
                  error,
                  favorite ? "It was not added to Favorites" : "It was not removed from Favorites",
                ),
            },
          ),
      } satisfies SettingsRowMenuItem;
    },
    [ids, toggle],
  );
}
