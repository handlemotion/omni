import { connectRealtime } from "@omni/client";
import type { QueryClient } from "@tanstack/react-query";
import { onWake } from "./connectivity.ts";
import { claimThread, shouldShow, showNotification } from "./desktop-notifications.ts";
import { threadQuery } from "./mail-queries.ts";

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
      if (event.type === "mail.arrived") void announceMail(client, orgId, event.threadIds, options);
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
  for (const threadId of threadIds) {
    const thread = await client
      .fetchQuery({ ...threadQuery(threadId), staleTime: 0 })
      .catch(() => undefined);
    const latest = thread?.messages.at(-1);
    if (!thread || !latest || thread.read || latest.fromTeam || latest.automated) continue;
    if (!claimThread(threadId)) continue;
    showNotification(
      {
        tag: `mail:${latest.id}`,
        title: latest.fromName || latest.fromAddress,
        body: latest.subject || "(no subject)",
      },
      () => options.open({ orgId, threadId }),
    );
  }
}
