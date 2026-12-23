import { prunePushTokens, pushTokensFor, type Db } from "@omni/db";
import type { Config } from "./env.ts";
import { createLogger } from "./log.ts";

const EXPO_PUSH_TIMEOUT_MS = 10_000;

interface ExpoPushTicket {
  status?: string;
  details?: { error?: string };
}

/** A push to these members' phones; failures are logged and dropped. */
export const pushToMembers = (
  db: Db,
  config: Config,
  memberIds: string[],
  message: { title: string; body: string },
) => sendExpoPush(db, config, memberIds, message);

export async function sendExpoPush(
  db: Db,
  config: Config,
  memberIds: string[],
  message: { title: string; body: string },
) {
  const tokens = await pushTokensFor(db, memberIds);
  if (tokens.length === 0) return;
  const log = createLogger({ component: "realtime" });
  try {
    const response = await fetch(config.EXPO_PUSH_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(config.EXPO_ACCESS_TOKEN
          ? { authorization: `Bearer ${config.EXPO_ACCESS_TOKEN}` }
          : {}),
      },
      body: JSON.stringify(tokens.map((t) => ({ to: t.expoToken, ...message, sound: "default" }))),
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
    const deadTokens = payload.data.flatMap((ticket, index) =>
      ticket?.status === "error" && ticket.details?.error === "DeviceNotRegistered" && tokens[index]
        ? [tokens[index].expoToken]
        : [],
    );
    if (deadTokens.length > 0) await prunePushTokens(db, deadTokens);
  } catch (error) {
    log.warn("expo.push_failed", { error });
  }
}
