import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";
import type { StorageNode } from "./storage.ts";

/** The member's Favorites in their spaces, the first saved first. */
export const storageFavoritesQuery = () =>
  queryOptions({
    queryKey: keys.storageFavorites(),
    queryFn: ({ signal }) => call(api.storage.favorites.$get(undefined, { init: { signal } })),
    select: (data) => data.nodes,
  });

type Favorites = { nodes: StorageNode[] };

/**
 * `mutate({ node, favorite })` adds a file or folder to the member's Favorites, or takes it out.
 * The sidebar shows the change at once and puts it back if the Worker refuses it.
 */
export const toggleFavoriteMutation = (client: QueryClient) =>
  mutationOptions({
    meta: { handlesError: true },
    mutationFn: ({ node, favorite }: { node: StorageNode; favorite: boolean }) =>
      favorite
        ? call(api.storage.favorites[":id"].$put({ param: { id: node.id } }))
        : call(api.storage.favorites[":id"].$delete({ param: { id: node.id } })),
    onMutate: async ({ node, favorite }) => {
      const key = keys.storageFavorites();
      await client.cancelQueries({ queryKey: key });
      const held = client.getQueryData<Favorites>(key);
      if (held) {
        const others = held.nodes.filter((each) => each.id !== node.id);
        client.setQueryData<Favorites>(key, { nodes: favorite ? [...others, node] : others });
      }
      return { held };
    },
    onError: (_error, _change, context) => {
      if (context?.held) client.setQueryData(keys.storageFavorites(), context.held);
    },
    onSettled: () => client.invalidateQueries({ queryKey: keys.storageFavorites() }),
  });

/** Where the bytes in the member's spaces sit (`GET /usage/breakdown`). */
export const storageBreakdownQuery = () =>
  queryOptions({
    queryKey: keys.storageBreakdown(),
    queryFn: ({ signal }) =>
      call(api.storage.usage.breakdown.$get(undefined, { init: { signal } })),
  });
