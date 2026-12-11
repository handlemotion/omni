import { sql, type AnyColumn, type SQL } from "drizzle-orm";

/**
 * Keyset position: `at` is a timestamp as an ISO string with Postgres's full microsecond
 * precision (a `Date` drops it, and the page boundary row would then come back on the next page).
 */
export interface ConversationCursor {
  at: string;
  id: string;
}

/** Formats a timestamp as a `ConversationCursor.at`, keeping its microseconds. */
export function cursorAt(at: SQL | AnyColumn) {
  return sql<string>`to_char((${at}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
}
