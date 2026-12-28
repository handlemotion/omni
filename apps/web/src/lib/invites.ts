import { mutationOptions, queryOptions, type QueryClient } from "@tanstack/react-query";
import type { Api } from "@omni/client";
import type { InferResponseType } from "hono/client";
import { api, call } from "./api.ts";
import { keys } from "./query-keys.ts";

type InviteList = InferResponseType<Api["calendar"]["invites"]["$get"], 200>["invites"];
export type CalendarEvent = InviteList[number]["event"];
export type InviteAnswer = "accepted" | "declined" | "tentative";

const answering = () => [...keys.invites(), "answer"] as const;

/** The invitations a thread's messages carry. */
export const threadInvitesQuery = (threadId: string) =>
  queryOptions({
    queryKey: [...keys.invites(), threadId],
    queryFn: ({ signal }) =>
      call(api.calendar.invites.$get({ query: { thread: threadId } }, { init: { signal } })),
    select: (body) => body.invites,
  });

export const answerInviteMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: answering(),
    mutationFn: (input: { id: string; response: InviteAnswer }) =>
      call(
        api.calendar.events[":id"].answer.$post({
          param: { id: input.id },
          json: { response: input.response },
        }),
      ),
    onSettled: () => client.invalidateQueries({ queryKey: keys.invites() }),
  });

/** An invitation changed elsewhere: read them again, unless an answer of ours is still on its way. */
export function invitesChangedElsewhere(client: QueryClient) {
  if (client.isMutating({ mutationKey: answering() }) > 0) return;
  void client.invalidateQueries({ queryKey: keys.invites() });
}
