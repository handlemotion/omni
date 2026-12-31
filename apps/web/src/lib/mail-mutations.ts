import { mutationOptions, type QueryClient } from "@tanstack/react-query";
import { idempotencyHeader, retryUnreached } from "@omni/client";
import { api, call } from "./api.ts";
import {
  applyEffect,
  holdQueries,
  invalidateThread,
  pendingEffects,
  restoreFailed,
  restoreQueries,
  snapshotThread,
  type Snapshot,
  type ThreadEffect,
} from "./cache.ts";
import { listQueryOf } from "./mail-queries.ts";
import { addPending, updatePending } from "./pending.ts";
import { keys } from "./query-keys.ts";
import { leavesView } from "./threads.ts";
import type { ThreadFilter } from "./types.ts";

export interface Keyed {
  key: string;
}

const retry = retryUnreached(10);

const scope = { id: "mail-actions" };

const header = idempotencyHeader;

function optimistic<V extends Keyed & { threadId: string }>(
  client: QueryClient,
  effect: (variables: V) => ThreadEffect,
  failed: (variables: V) => string,
) {
  return {
    meta: { optimistic: effect, failed },
    onMutate: async (variables: V) => {
      const snapshot = await snapshotThread(client, variables.threadId);
      applyEffect(client, effect(variables));
      return { snapshot };
    },
    onError: (_error: Error, variables: V, result: { snapshot: Snapshot } | undefined) =>
      restoreFailed(client, result?.snapshot, variables),
    onSettled: (_data: unknown, _error: unknown, { threadId }: V) =>
      void invalidateThread(client, threadId),
  };
}

export const markReadMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "mark-read"],
    retry,
    scope,
    mutationFn: ({ threadId, read, key }: Keyed & { threadId: string; read: boolean }) =>
      call(
        api.threads[":id"].state.$patch({
          param: { id: threadId },
          header: header(key),
          json: { read },
        }),
      ),
    ...optimistic(
      client,
      ({ threadId, read }: Keyed & { threadId: string; read: boolean }) => ({
        threadId,
        patch: { read, unread: !read },
      }),
      ({ read }) => (read ? "Couldn't mark as read" : "Couldn't mark as unread"),
    ),
    onSettled: () => void client.invalidateQueries({ queryKey: keys.counts() }),
  });

/**
 * Files the thread under an AI view (its lane) as the member's choice. `null` clears it.
 */
export const threadLaneMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "lane"],
    retry,
    scope,
    mutationFn: ({ threadId, lane, key }: ThreadLaneVariables) =>
      call(
        api.threads[":id"].lane.$put({
          param: { id: threadId },
          header: header(key),
          json: { lane },
        }),
      ),
    ...optimistic(
      client,
      ({ threadId, lane }: ThreadLaneVariables) => ({
        threadId,
        patch: { lane, triage: lane, triageSource: "person" },
        leaves: (_view, filter) => !!filter.lane && filter.lane !== lane,
      }),
      () => "Couldn't change the view",
    ),
  });

export interface ThreadLaneVariables extends Keyed {
  threadId: string;
  lane: "needs_reply" | "waiting_on_them" | null;
}

/** Puts one of the member's labels on the thread (`on`) or takes it off. */
export const threadLabelMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "label"],
    retry,
    scope,
    mutationFn: ({ threadId, labelId, on, key }: ThreadLabelVariables) => {
      const route = api.threads[":id"].labels[":labelId"];
      const request = { param: { id: threadId, labelId }, header: header(key) };
      return call(on ? route.$put(request) : route.$delete(request));
    },
    ...optimistic(
      client,
      ({ threadId, labelId, on, labels }: ThreadLabelVariables) => ({
        threadId,
        patch: { labels },
        leaves: (_view, filter) => !on && filter.label === labelId,
      }),
      ({ on }) => (on ? "Couldn't add it to the view" : "Couldn't take it out of the view"),
    ),
  });

export interface ThreadLabelVariables extends Keyed {
  threadId: string;
  labelId: string;
  on: boolean;
  /** The thread's labels once this applies, for the rows before the server answers. */
  labels: string[];
}

/** Moves every copy of the thread to the mailbox's Trash; it leaves the Inbox for everyone. */
export const trashMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "trash"],
    retry,
    scope,
    mutationFn: ({ threadId, key }: Keyed & { threadId: string }) =>
      call(api.threads[":id"].trash.$post({ param: { id: threadId }, header: header(key) })),
    ...optimistic(
      client,
      ({ threadId }: Keyed & { threadId: string }) => ({
        threadId,
        patch: { archived: true },
        leaves: (view) => leavesView("trash", view),
      }),
      () => "Couldn't move to Trash",
    ),
  });

/**
 * `spam: true` moves every copy to the mailbox's Junk folder; `false` moves them from Junk back
 * to the Inbox.
 */
export const spamMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "spam"],
    retry,
    scope,
    mutationFn: ({ threadId, spam, key }: Keyed & { threadId: string; spam: boolean }) => {
      const request = { param: { id: threadId }, header: header(key) };
      return call(
        spam
          ? api.threads[":id"].spam.$post(request)
          : api.threads[":id"]["not-spam"].$post(request),
      );
    },
    ...optimistic(
      client,
      ({ threadId, spam }: Keyed & { threadId: string; spam: boolean }) => ({
        threadId,
        patch: { archived: spam },
        leaves: (view) => leavesView(spam ? "spam" : "notSpam", view),
      }),
      ({ spam }) => (spam ? "Couldn't report as spam" : "Couldn't move out of Spam"),
    ),
  });

export interface ReadAllVariables extends Keyed {
  /** The list being marked read: the Worker marks every unread thread it holds, loaded or not. */
  filter: ThreadFilter;
  /** The list's unread rows on screen now, shown read until the server answers. */
  threadIds: string[];
}

const READ_ALL_ROUNDS = 10;

const readAllEffect = ({ threadIds }: ReadAllVariables) =>
  threadIds.map((threadId) => ({ threadId, patch: { read: true, unread: false } }));

/**
 * Marks every unread thread in the list read, in one request (a few for a very long list): the
 * same write as Mark read, per thread, on the Worker. The rows on screen turn read at once and
 * come back as they were if it fails.
 */
export const markAllReadMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "read-all"],
    meta: { optimistic: readAllEffect, failed: () => "Couldn't mark all as read" },
    retry,
    scope,
    mutationFn: async ({ filter, key }: ReadAllVariables) => {
      const threadIds: string[] = [];
      for (let round = 0; round < READ_ALL_ROUNDS; round++) {
        const page = await call(
          api.threads.read.$post({ query: listQueryOf(filter), header: header(key) }),
        );
        threadIds.push(...page.threadIds);
        if (!page.more) break;
      }
      return { threadIds };
    },
    onMutate: async (variables: ReadAllVariables) => {
      const snapshot = await holdQueries(client, keys.threadLists());
      for (const effect of readAllEffect(variables)) applyEffect(client, effect);
      return { snapshot };
    },
    onError: (_error, variables, result) => {
      restoreQueries(client, result?.snapshot);
      for (const effect of pendingEffects(client, variables)) applyEffect(client, effect);
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.threadLists() }),
        client.invalidateQueries({ queryKey: keys.counts() }),
        client.invalidateQueries({ queryKey: [...keys.mail(), "thread"] }),
      ]),
  });

export interface ReplyVariables extends Keyed {
  threadId: string;
  text: string;
  html?: string | undefined;
  replyAll?: boolean | undefined;
}

/**
 * Replies to the thread's latest message. The reply shows at once as a pending send (see
 * `pending.ts`); the real message replaces it when it arrives, matched by Message-ID.
 */
export const replyMutation = (client: QueryClient) =>
  mutationOptions({
    mutationKey: [...keys.mail(), "reply"],
    retry,
    scope,
    mutationFn: ({ threadId, text, html, replyAll = false, key }: ReplyVariables) =>
      call(
        api.threads[":id"].reply.$post({
          param: { id: threadId },
          header: header(key),
          json: { text, replyAll, ...(html ? { html } : {}) },
        }),
      ),
    onMutate: ({ threadId, text, html, replyAll = false, key }) => {
      addPending(client, {
        key,
        threadId,
        text,
        html,
        replyAll,
        createdAt: new Date().toISOString(),
        status: "sending",
      });
    },
    onSuccess: ({ actionId, messageIdHeader }, { threadId, key }) => {
      updatePending(client, threadId, key, {
        status: "queued",
        actionId,
        messageIdHeader: messageIdHeader ?? undefined,
      });
    },
    onError: (error, { threadId, key }) => {
      updatePending(client, threadId, key, { status: "failed", error: error.message });
    },
  });

/**
 * Leaves the mailing list `messageId` came from: the Worker posts the list's one-click URL or
 * queues its unsubscribe email. A list that only offers a page is opened by the app instead.
 */
export const unsubscribeMutation = (client: QueryClient) =>
  mutationOptions({
    meta: { handlesError: true },
    mutationKey: [...keys.mail(), "unsubscribe"],
    retry,
    scope,
    mutationFn: ({ threadId, messageId, key }: Keyed & { threadId: string; messageId: string }) =>
      call(
        api.threads[":id"].unsubscribe.$post({
          param: { id: threadId },
          header: header(key),
          json: { messageId },
        }),
      ),
    onSuccess: (_data, { threadId }) => void invalidateThread(client, threadId),
  });
