import type { MailActionKind } from "@omni/contracts";
import {
  mailboxAudience,
  membersAccepting,
  type Db,
  type MailArrivalPreview,
  type NotificationKind,
} from "@omni/db";
import { openDb } from "./db.ts";
import type { Config } from "./env.ts";
import { sendExpoPush, sendExpoPushes } from "./realtime-push.ts";

/** The workspace's realtime object: one per org, named by its id. */
export function realtimeOf(env: Env, orgId: string) {
  return env.REALTIME.get(env.REALTIME.idFromName(orgId));
}

/**
 * Tells every member who can see the mailboxes that these threads changed: `changed` for the
 * mail views and `thread.changed` for helpdesk views. Members with no app open on a mailbox in
 * `push` get an Expo notification instead (when enabled). Watch sockets hear `arrived`, the new
 * mail among the changes (`newArrivals`), as `mail.arrived`.
 */
export async function fanOut(
  env: Env,
  db: Db,
  config: Config,
  changes: Map<string, Set<string>>,
  options: {
    push?: Set<string>;
    arrived?: Map<string, Set<string>>;
    previews?: Map<string, MailArrivalPreview[]>;
  } = {},
) {
  const audience = await mailboxAudience(db, [...changes.keys()]);
  const offlineByMailbox = new Map<
    string,
    { orgId: string; address: string; memberIds: string[]; threadId?: string }
  >();
  const deliveries: Promise<void>[] = [];
  for (const [mailboxId, threadSet] of changes) {
    const rows = audience.filter((row) => row.mailboxId === mailboxId);
    const first = rows[0];
    if (!first) continue;
    const threadIds = [...threadSet];
    const stub = realtimeOf(env, first.orgId);
    const arrived = options.arrived?.get(mailboxId);
    const previews = options.previews?.get(mailboxId);
    const targetThreadId =
      arrived?.size === 1 ? [...arrived][0] : threadIds.length === 1 ? threadIds[0] : undefined;
    deliveries.push(
      (async () => {
        const offline = await stub.send(
          rows.map((row) => row.memberId),
          [
            { type: "changed", mailboxId, threadIds },
            { type: "thread.changed", mailboxId, threadIds },
            ...(arrived?.size
              ? [
                  {
                    type: "mail.arrived" as const,
                    mailboxId,
                    threadIds: [...arrived],
                    ...(previews?.length ? { previews } : {}),
                  },
                ]
              : []),
          ],
        );
        if (options.push?.has(mailboxId) && offline.length > 0) {
          offlineByMailbox.set(mailboxId, {
            orgId: first.orgId,
            address: first.address,
            memberIds: offline,
            ...(targetThreadId ? { threadId: targetThreadId } : {}),
          });
        }
      })(),
    );
  }
  await Promise.all(deliveries);
  if (config.EXPO_PUSH_ENABLED && offlineByMailbox.size > 0) {
    const allOffline = [
      ...new Set([...offlineByMailbox.values()].flatMap((entry) => entry.memberIds)),
    ];
    const pushConn = openDb(env, 1);
    try {
      const accepted = new Set(
        await membersAccepting(pushConn.db, allOffline, "customer_reply", "push"),
      );
      const items = [...offlineByMailbox.values()].flatMap(
        ({ orgId, address, memberIds, threadId }) => {
          const pushTargets = memberIds.filter((id) => accepted.has(id));
          return pushTargets.length > 0
            ? [
                {
                  memberIds: pushTargets,
                  title: address,
                  body: "New message",
                  data: { orgId, ...(threadId ? { threadId } : {}) },
                },
              ]
            : [];
        },
      );
      if (items.length > 0) await sendExpoPushes(pushConn.db, config, items);
    } finally {
      await pushConn.close({ timeout: 0 });
    }
  }
}

/**
 * Tells this member's own apps, on every device, that their state on a thread changed: read,
 * Done, Later. That state is theirs alone, so teammates are not told, and nothing else would
 * tell their other devices (a phone left open kept a read thread unread, and its badge).
 */
export async function announceToMember(
  env: Env,
  input: { orgId: string; memberId: string; mailboxId: string; threadId: string | string[] },
) {
  const stub = realtimeOf(env, input.orgId);
  await stub.broadcast([input.memberId], {
    type: "changed",
    mailboxId: input.mailboxId,
    threadIds: typeof input.threadId === "string" ? [input.threadId] : input.threadId,
  });
}

/** Tells everyone who can see the mailbox that threads were merged, so readers can follow. */
export async function announceMerges(
  env: Env,
  db: Db,
  merges: { mailboxId: string; intoThreadId: string; fromThreadIds: string[] }[],
) {
  const audience = await mailboxAudience(db, [...new Set(merges.map((m) => m.mailboxId))]);
  for (const { mailboxId, intoThreadId, fromThreadIds } of merges) {
    const rows = audience.filter((row) => row.mailboxId === mailboxId);
    const first = rows[0];
    if (!first) continue;
    const stub = realtimeOf(env, first.orgId);
    await stub.broadcast(
      rows.map((row) => row.memberId),
      { type: "merged", mailboxId, intoThreadId, fromThreadIds },
    );
  }
}

const PUSH_COPY: Record<NotificationKind, { title: string; body: string }> = {
  mention: { title: "Wok", body: "You were mentioned" },
  assigned: { title: "Wok", body: "A conversation was assigned to you" },
  customer_reply: { title: "Wok", body: "New customer reply" },
  note: { title: "Wok", body: "New internal note" },
  sla_at_risk: { title: "Wok", body: "SLA at risk" },
  sla_breached: { title: "Wok", body: "SLA breached" },
  member_joined: { title: "Wok", body: "A teammate joined your workspace" },
  comment: { title: "Wok", body: "New comment" },
};

/** Tells these members, whose preferences allow it, that they have a new notification. */
export async function notifyMembers(
  env: Env,
  db: Db,
  input: {
    orgId: string;
    threadId: string | null;
    memberIds: string[];
    kind: NotificationKind;
    config?: Config;
  },
) {
  if (input.memberIds.length === 0) return;
  const sendRealtime = async () => {
    const accepting = await membersAccepting(db, input.memberIds, input.kind, "realtime");
    if (accepting.length === 0) return;
    const stub = realtimeOf(env, input.orgId);
    await stub.broadcast(accepting, {
      type: "notification",
      threadId: input.threadId,
      kind: input.kind,
    });
  };
  const config = input.config;
  if (!config?.EXPO_PUSH_ENABLED) {
    await sendRealtime();
    return;
  }
  const sendPush = async () => {
    const pushConn = openDb(env, 1);
    try {
      const pushTargets = await membersAccepting(pushConn.db, input.memberIds, input.kind, "push");
      if (pushTargets.length > 0) {
        await sendExpoPush(pushConn.db, config, pushTargets, {
          ...PUSH_COPY[input.kind],
          data: { orgId: input.orgId, ...(input.threadId ? { threadId: input.threadId } : {}) },
        });
      }
    } finally {
      await pushConn.close({ timeout: 0 });
    }
  };
  await Promise.all([sendRealtime(), sendPush()]);
}

/** Tells these members that notifications they had about the thread are gone. */
export async function withdrawNotifications(
  env: Env,
  input: { orgId: string; threadId: string; memberIds: string[] },
) {
  if (input.memberIds.length === 0) return;
  const stub = realtimeOf(env, input.orgId);
  await stub.broadcast(input.memberIds, { type: "notification.removed", threadId: input.threadId });
}

/** Tells each member whose action finished, on their org's realtime object. */
export async function notifySucceededActions(
  env: Env,
  done: {
    orgId: string;
    mailboxId: string;
    memberId: string;
    actionId: string;
    kind: MailActionKind;
  }[],
) {
  for (const { orgId, mailboxId, memberId, actionId, kind } of done) {
    const stub = realtimeOf(env, orgId);
    await stub.broadcast([memberId], { type: "action.succeeded", mailboxId, actionId, kind });
  }
}

/** Tells each member whose action failed for good, on their org's realtime object. */
export async function notifyFailedActions(
  env: Env,
  failures: { orgId: string; memberId: string | null; actionId: string; error: string }[],
) {
  for (const { orgId, memberId, actionId, error } of failures) {
    if (!memberId) continue;
    const stub = realtimeOf(env, orgId);
    await stub.broadcast([memberId], { type: "action", actionId, status: "failed", error });
  }
}
