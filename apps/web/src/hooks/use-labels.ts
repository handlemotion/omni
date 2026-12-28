import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, call } from "../lib/api.ts";
import type { LabelColor, LabelIcon } from "../lib/labels.ts";
import { labelsQuery } from "../lib/mail-queries.ts";
import { keys } from "../lib/query-keys.ts";

/** The member's labels: the AI ones (Needs reply, Awaiting reply), then their own. */
export function useLabels() {
  return useQuery(labelsQuery());
}

function useRefetchLabels() {
  const client = useQueryClient();
  return () => void client.invalidateQueries({ queryKey: keys.labels() });
}

/** `mutate({ name, color?, icon?, parentId? })`: a new label of yours. */
export function useCreateLabel() {
  const onSettled = useRefetchLabels();
  return useMutation({
    mutationFn: (json: {
      name: string;
      color?: LabelColor;
      icon?: LabelIcon;
      parentId?: string | null;
    }) => call(api.labels.$post({ json })),
    onSettled,
  });
}

/** `mutate({ id, name?, color?, icon?, parentId? })`: changes or moves one of your labels. */
export function useUpdateLabel() {
  const onSettled = useRefetchLabels();
  return useMutation({
    mutationFn: ({
      id,
      ...json
    }: {
      id: string;
      name?: string;
      color?: LabelColor;
      icon?: LabelIcon;
      parentId?: string | null;
    }) => call(api.labels[":id"].$patch({ param: { id }, json })),
    onSettled,
  });
}

/** `mutate(id)`: deletes one of your labels (and its children) from every thread. */
export function useDeleteLabel() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => call(api.labels[":id"].$delete({ param: { id } })),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: keys.labels() });
      void client.invalidateQueries({ queryKey: keys.threadLists() });
    },
  });
}
