import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { isLabelled } from "../lib/labels.ts";
import type { MailLabel, ThreadFilter } from "../lib/types.ts";
import {
  markAllReadMutation,
  markReadMutation,
  replyMutation,
  spamMutation,
  threadLabelMutation,
  threadLaneMutation,
  trashMutation,
  unsubscribeMutation,
} from "../lib/mail-mutations.ts";
import { dismissFailure, type ActionFailure } from "../lib/pending.ts";
import { keys } from "../lib/query-keys.ts";
import { useKeyedMutation } from "./keyed-mutation.ts";
import { useShortcut } from "./use-shortcuts.ts";

/** `mutate({ threadId, read })`. On a shared mailbox, read state is yours alone. */
export function useMarkRead() {
  return useKeyedMutation(markReadMutation(useQueryClient()));
}

/**
 * The Mark all as read key: every unread thread in this list, as its filter has it, the loaded
 * rows and the ones not loaded yet. Off when nothing loaded is unread and no more is to load.
 */
export function useMarkAllReadShortcut(
  filter: ThreadFilter,
  threads: { id: string; unread: boolean }[],
  hasMore: boolean,
) {
  const { mutate, isPending } = useKeyedMutation(markAllReadMutation(useQueryClient()));
  const threadIds = threads.filter((t) => t.unread).map((t) => t.id);
  const enabled = !isPending && (threadIds.length > 0 || hasMore);
  useShortcut("readAll", () => mutate({ filter, threadIds }), enabled);
}

/** `mutate({ threadId, lane })`: files the thread under an AI view (`null` clears it). */
export function useSetThreadLane() {
  return useKeyedMutation(threadLaneMutation(useQueryClient()));
}

export function useSetThreadLabel() {
  return useKeyedMutation(threadLabelMutation(useQueryClient()));
}

export function useToggleLabel() {
  const setLabel = useSetThreadLabel();
  const setLane = useSetThreadLane();
  return (
    row: { id: string; lane?: string | null | undefined; labels?: string[] | undefined },
    label: MailLabel,
  ) => {
    const on = isLabelled(row, label);
    if (label.kind === "ai") {
      const lane = on ? null : (label.id as "needs_reply" | "waiting_on_them");
      return setLane.mutate({ threadId: row.id, lane });
    }
    const labels = row.labels ?? [];
    setLabel.mutate({
      threadId: row.id,
      labelId: label.id,
      on: !on,
      labels: on ? labels.filter((id) => id !== label.id) : [...labels, label.id],
    });
  };
}

/** `mutate({ threadId })`: every copy goes to the mailbox's Trash. */
export function useMoveToTrash() {
  return useKeyedMutation(trashMutation(useQueryClient()));
}

/** `mutate({ threadId, spam })`: moves copies to Junk (`true`) or back to Inbox (`false`). */
export function useMarkSpam() {
  return useKeyedMutation(spamMutation(useQueryClient()));
}

/** `mutate({ threadId, messageId })`: leaves the mailing list that message came from. */
export function useUnsubscribe() {
  return useKeyedMutation(unsubscribeMutation(useQueryClient()));
}

/**
 * `mutate({ threadId, text, html?, replyAll? })`. The reply appears in `useThread(...).pending`
 * immediately and is replaced by the real message when it arrives.
 */
export function useSendReply() {
  return useKeyedMutation(replyMutation(useQueryClient()));
}

/**
 * Marks the thread read once when it is opened unread. Opening it again after marking it
 * unread by hand does not fight the user: it runs once per thread id per mount.
 */
export function useMarkReadOnOpen(thread: { id: string; read: boolean } | undefined) {
  const { mutate } = useMarkRead();
  const done = useRef<string | null>(null);
  useEffect(() => {
    if (!thread || done.current === thread.id) return;
    done.current = thread.id;
    if (!thread.read) mutate({ threadId: thread.id, read: true });
  }, [thread, mutate]);
}

/**
 * Outbox actions that failed for good and are not shown on a pending reply (a new message that
 * could not be sent, an archive that did not reach the server). Dismiss each once shown.
 */
export function useActionFailures() {
  const client = useQueryClient();
  const failures =
    useQuery({
      queryKey: keys.failures(),
      queryFn: () => [] as ActionFailure[],
      initialData: [] as ActionFailure[],
    }).data ?? [];
  const dismiss = useCallback((actionId: string) => dismissFailure(client, actionId), [client]);
  return { failures, dismiss };
}
