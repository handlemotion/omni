import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";

export const labelsQuery = () =>
  queryOptions({
    queryKey: keys.labels(),
    queryFn: ({ signal }) => call(api.labels.$get({}, { init: { signal } })),
    select: (data) => data.labels.filter((label) => label.kind === "custom"),
    staleTime: 5 * 60_000,
  });

/** The member's own views (labels), each parent before its children; the AI ones are pages. */
export const useOwnViews = () => useQuery(labelsQuery());

/** `mutate(name)`: a new view of the member's. */
export function useCreateView() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => call(api.labels.$post({ json: { name } })),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.labels() }),
  });
}
