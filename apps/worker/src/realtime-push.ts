import { prunePushTokens, pushTokensFor, type Db } from "@omni/db";
import type { Config } from "./env.ts";
import { createLogger } from "./log.ts";

const EXPO_PUSH_TIMEOUT_MS = 10_000;
const EXPO_PUSH_CHUNK = 100;

interface ExpoPushTicket {
  status?: string;
  details?: { error?: string };
}

export interface ExpoPushMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface ExpoPushItem extends ExpoPushMessage {
  memberIds: string[];
}

/** A push to these members' phones; failures are logged and dropped. */
export const pushToMembers = (
  db: Db,
  config: Config,
  memberIds: string[],
  message: ExpoPushMessage,
) => sendExpoPush(db, config, memberIds, message);

export const sendExpoPush = (
  db: Db,
  config: Config,
  memberIds: string[],
  message: ExpoPushMessage,
) => sendExpoPushes(db, config, [{ memberIds, ...message }]);

/**
 * Sends one or more push notifications in parallel 100-message chunks with high priority, using
 * one DB query to load all device tokens and one delete to prune `DeviceNotRegistered` tokens.
 */
export async function sendExpoPushes(db: Db, config: Config, items: ExpoPushItem[]) {
  const allMemberIds = [...new Set(items.flatMap((item) => item.memberIds))];
  if (allMemberIds.length === 0) return;
  const tokens = await pushTokensFor(db, allMemberIds);
  if (tokens.length === 0) return;

  const byMember = new Map<string, string[]>();
  for (const row of tokens) {
    const list = byMember.get(row.memberId) ?? [];
    list.push(row.expoToken);
    byMember.set(row.memberId, list);
  }
  const messages = items.flatMap((item) =>
    item.memberIds.flatMap((memberId) =>
      (byMember.get(memberId) ?? []).map((to) => ({
        to,
        title: item.title,
        body: item.body,
        ...(item.data ? { data: item.data } : {}),
        sound: "default",
        priority: "high",
      })),
    ),
  );
  if (messages.length === 0) return;

  const chunks: (typeof messages)[] = [];
  for (let i = 0; i < messages.length; i += EXPO_PUSH_CHUNK) {
    chunks.push(messages.slice(i, i + EXPO_PUSH_CHUNK));
  }
  const log = createLogger({ component: "realtime" });
  const headers = {
    "content-type": "application/json",
    ...(config.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${config.EXPO_ACCESS_TOKEN}` } : {}),
  };
  const deadTokens = new Set<string>();
  await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const response = await fetch(config.EXPO_PUSH_URL, {
          method: "POST",
          headers,
          body: JSON.stringify(chunk),
          signal: AbortSignal.timeout(EXPO_PUSH_TIMEOUT_MS),
        });
        if (!response.ok) {
          log.warn("expo.push_failed", { status: response.status });
          return;
        }
        const payload = (await response.json().catch(() => null)) as {
          data?: ExpoPushTicket[];
        } | null;
        if (!Array.isArray(payload?.data)) return;
        for (let index = 0; index < payload.data.length; index++) {
          const ticket = payload.data[index];
          const sent = chunk[index];
          if (
            ticket?.status === "error" &&
            ticket.details?.error === "DeviceNotRegistered" &&
            sent
          ) {
            deadTokens.add(sent.to);
          }
        }
      } catch (error) {
        log.warn("expo.push_failed", { error });
      }
    }),
  );
  if (deadTokens.size > 0) await prunePushTokens(db, [...deadTokens]);
}
