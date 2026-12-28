import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { answerInviteMutation, threadInvitesQuery } from "@/lib/invites.ts";

export const useThreadInvites = (threadId: string) => useQuery(threadInvitesQuery(threadId));

/** `mutate({ id, response })` answers an invitation. */
export const useAnswerInvite = () => useMutation(answerInviteMutation(useQueryClient()));
