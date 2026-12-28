import { idempotencyHeader, retryUnreached, type Api } from "@omni/client";
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { useRef } from "react";
import { api, call, inWorkspace } from "./api.ts";
import { useSent, type SendAttachment } from "./compose.ts";
import { keys } from "./query-keys.ts";

export type Draft = InferResponseType<Api["drafts"][":id"]["$get"], 200>;
export type DraftSummary = InferResponseType<Api["drafts"]["$get"], 200>["drafts"][number];

const retry = retryUnreached(3);

const draftsQuery = (mailboxId: string | undefined) =>
  infiniteQueryOptions({
    queryKey: keys.drafts(mailboxId),
    queryFn: ({ signal }) =>
      call(api.drafts.$get({ query: mailboxId ? { mailboxId } : {} }, { init: { signal } })),
    initialPageParam: null,
    getNextPageParam: () => undefined,
    select: (data) => data.pages.flatMap((page) => page.drafts),
  });

/** The drafts of one mailbox, or of every one the person can open, last edited first. */
export const useDrafts = (mailboxId: string | undefined) =>
  useInfiniteQuery(draftsQuery(mailboxId));

/** One draft to go on writing, read afresh each time: a save must name its latest version. */
export const useDraft = (id: string) =>
  useQuery({
    queryKey: keys.draft(id),
    queryFn: ({ signal }) => call(api.drafts[":id"].$get({ param: { id } }, { init: { signal } })),
    gcTime: 0,
    staleTime: Infinity,
  });

/** `mutate({ id, workspace })`: throws a draft away for good. */
export function useDeleteDraft() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, workspace }: { id: string; workspace: string | null }) =>
      call(api.drafts[":id"].$delete({ param: { id } }, inWorkspace(workspace))),
    retry,
    onSettled: () => void client.invalidateQueries({ queryKey: keys.draftLists() }),
  });
}

/** What the composer holds, to keep as a draft or to send as one. */
export interface DraftContent {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  attachments: SendAttachment[];
}

/** What a draft is of: new mail, or a reply to or forward of a conversation's message. */
export interface DraftOf {
  mailboxId: string;
  kind: "new" | "reply" | "forward";
  threadId?: string;
  sourceMessageId?: string;
}

interface SendDraftVariables {
  content: DraftContent;
  key: string;
  basedOnMessageId?: string;
  workspace: string | null;
}

const addresses = (list: string[]) => list.map((address) => ({ name: null, address }));

const stored = (content: DraftContent) => ({
  to: addresses(content.to),
  cc: addresses(content.cc),
  bcc: addresses(content.bcc),
  subject: content.subject,
  bodyText: content.text,
  attachments: content.attachments.map((a) =>
    a.kind === "upload" ? { uploadId: a.uploadId } : { attachmentId: a.attachmentId },
  ),
});

const listed = (people: { address: string }[]) => people.map((one) => one.address).join();

const isOurs = (latest: Draft, before: number, content: DraftContent) =>
  latest.version === before + 1 &&
  latest.bodyText === content.text &&
  latest.subject === content.subject &&
  latest.attachments.length === content.attachments.length &&
  listed(latest.to) === content.to.join() &&
  listed(latest.cc) === content.cc.join() &&
  listed(latest.bcc) === content.bcc.join();

/**
 * Keeps the composer's message as a draft, and sends the one it was opened from (`resumed`): the
 * Worker deletes a draft as it queues its send. A desktop draft's formatting stays while its text
 * is untouched; the phone writes plain text.
 */
export function useDraftOf(of: DraftOf, resumed: Draft | undefined) {
  const client = useQueryClient();
  const sent = useSent();
  const held = useRef(resumed ? { version: resumed.version, saved: "" } : null);

  const update = async (draft: Draft, content: DraftContent, workspace: string | null) => {
    const now = held.current ?? { version: draft.version, saved: "" };
    const body = {
      ...stored(content),
      ...(content.text === draft.bodyText ? {} : { bodyHtml: null }),
    };
    const saved = JSON.stringify(body);
    if (now.saved === saved) return;
    const response = await api.drafts[":id"].$put(
      { param: { id: draft.id }, json: { ...body, version: now.version } },
      inWorkspace(workspace),
    );
    if (response.status === 409) {
      const { draft: latest } = (await response.json()) as unknown as { draft: Draft };
      if (!isOurs(latest, now.version, content))
        throw new Error("This draft was changed somewhere else.");
      held.current = { version: latest.version, saved };
      return;
    }
    const { version } = (await call(Promise.resolve(response))) as Draft;
    held.current = { version, saved };
  };

  const save = useMutation({
    mutationFn: async (vars: { content: DraftContent; workspace: string | null }) => {
      const { content, workspace } = vars;
      if (resumed) return update(resumed, content, workspace);
      await call(api.drafts.$post({ json: { ...of, ...stored(content) } }, inWorkspace(workspace)));
    },
    onSettled: () => void client.invalidateQueries({ queryKey: keys.draftLists() }),
  });

  const send = useMutation({
    mutationFn: async (vars: SendDraftVariables) => {
      if (!resumed) throw new Error("There is no draft to send.");
      await update(resumed, vars.content, vars.workspace);
      return call(
        api.drafts[":id"].send.$post(
          { param: { id: resumed.id }, header: idempotencyHeader(vars.key) },
          {
            ...inWorkspace(vars.workspace),
            init: { body: JSON.stringify({ basedOnMessageId: vars.basedOnMessageId }) },
          },
        ),
      );
    },
    retry,
    onSuccess: sent.onSuccess,
    onError: sent.onError,
    onSettled: () => sent.settle(of.threadId),
  });

  return { resumed, save, send };
}

export type ComposerDraft = ReturnType<typeof useDraftOf>;
