import { connectRealtime, type RealtimeEvent } from "@omni/client";
import type { QueryClient } from "@tanstack/react-query";
import { onWake } from "./connectivity.ts";
import { claimThread, shouldShow, showNotification } from "./desktop-notifications.ts";
import { threadQuery } from "./mail-queries.ts";

type ArrivalPreviews = Extract<RealtimeEvent, { type: "mail.arrived" }>["previews"];

/** What a click opens: a thread, or the workspace's inbox. */
export type WatchTarget = { orgId: string; threadId?: string };

const ONE_BY_ONE = 3;

interface WatchOptions {
  /** The workspace's name, for a notification that sums up a burst. */
  nameOf: (orgId: string) => string | undefined;
  open: (target: WatchTarget) => void;
}

/** Keeps a watch socket open for each of `orgIds` until the returned stop is called. */
export function watchWorkspaces(
  client: QueryClient,
  orgIds: readonly string[],
  options: WatchOptions,
) {
  const stops = orgIds.map((orgId) => watchWorkspace(client, orgId, options));
  return () => {
    for (const stop of stops) stop();
  };
}

function watchWorkspace(client: QueryClient, orgId: string, options: WatchOptions) {
  const socket = connectRealtime({
    baseUrl: window.location.origin,
    orgId,
    watch: true,
    onEvent: (event) => {
      if (event.type === "mail.arrived") {
        void announceMail(client, orgId, event.threadIds, event.previews, options);
      }
    },
  });
  const stopWaking = onWake(() => socket.wake());
  return () => {
    stopWaking();
    socket.close();
  };
}

async function announceMail(
  client: QueryClient,
  orgId: string,
  threadIds: readonly string[],
  previews: ArrivalPreviews,
  options: WatchOptions,
) {
  if (!shouldShow(orgId)) return;
  if (threadIds.length > ONE_BY_ONE) {
    const fresh = threadIds.filter((threadId) => claimThread(threadId));
    if (fresh.length === 0) return;
    showNotification(
      {
        tag: `mail:${orgId}:${fresh.join(",")}`,
        title: options.nameOf(orgId) ?? "Wok",
        body: fresh.length === 1 ? "1 new message" : `${fresh.length} new messages`,
      },
      () => options.open({ orgId }),
    );
    return;
  }
  const byThread = new Map((previews ?? []).map((p) => [p.threadId, p]));
  const missing: string[] = [];
  for (const threadId of threadIds) {
    const preview = byThread.get(threadId);
    if (!preview) {
      missing.push(threadId);
      continue;
    }
    if (!claimThread(threadId)) continue;
    showNotification(
      {
        tag: `mail:${preview.messageId}`,
        title: preview.fromName || preview.fromAddress,
        body: preview.subject || "(no subject)",
      },
      () => options.open({ orgId, threadId }),
    );
  }
  if (missing.length === 0) return;
  await Promise.all(
    missing.map(async (threadId) => {
      const thread = await client
        .fetchQuery({ ...threadQuery(threadId), staleTime: 0 })
        .catch(() => undefined);
      const latest = thread?.messages.at(-1);
      if (!thread || !latest || thread.read || latest.fromTeam || latest.automated) return;
      if (!claimThread(threadId)) return;
      showNotification(
        {
          tag: `mail:${latest.id}`,
          title: latest.fromName || latest.fromAddress,
          body: latest.subject || "(no subject)",
        },
        () => options.open({ orgId, threadId }),
      );
    }),
  );
}
