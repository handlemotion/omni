import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  storageBreakdownQuery,
  storageFavoritesQuery,
  toggleFavoriteMutation,
} from "../lib/storage-favorites.ts";

/** The member's Favorites, and which ids they hold. */
export function useFavorites() {
  const query = useQuery(storageFavoritesQuery());
  const nodes = useMemo(() => query.data ?? [], [query.data]);
  const ids = useMemo(() => new Set(nodes.map((node) => node.id)), [nodes]);
  return { ...query, nodes, ids };
}

export function useToggleFavorite() {
  return useMutation(toggleFavoriteMutation(useQueryClient()));
}

export function useStorageBreakdown() {
  return useQuery(storageBreakdownQuery());
}
