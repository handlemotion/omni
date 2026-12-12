import * as z from "zod/mini";
import { catch as fallback } from "zod/mini";

const optional = <T extends z.ZodMiniType>(schema: T) => fallback(z.optional(schema), undefined);
const ids = optional(z.array(z.string().check(z.minLength(1))).check(z.maxLength(20)));
const day = optional(z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)));

/** The filters a mail list keeps in its URL, so a reload or a shared link shows the same list. */
export const filterSearch = z.object({
  /** Any of these labels (`labels.id`). */
  labels: ids,
  /** Mail from any of these addresses. */
  from: ids,
  /** Any of these mailboxes (`mailboxes.id`). */
  mailboxes: ids,
  unread: optional(z.literal(true)),
  attachments: optional(z.literal(true)),
  /** First and last day shown, `YYYY-MM-DD`. */
  after: day,
  before: day,
});

export interface ListFilters {
  labels?: string[] | undefined;
  from?: string[] | undefined;
  mailboxes?: string[] | undefined;
  unread?: true | undefined;
  attachments?: true | undefined;
  after?: string | undefined;
  before?: string | undefined;
}

/** The search patch that clears every filter, for `search: (prev) => ({ ...prev, ...CLEARED })`. */
export const CLEARED: Record<keyof ListFilters, undefined> = {
  labels: undefined,
  from: undefined,
  mailboxes: undefined,
  unread: undefined,
  attachments: undefined,
  after: undefined,
  before: undefined,
};

/** How many filters are on: each chosen value counts, the date range once. */
export const activeCount = (filters: ListFilters) =>
  (filters.labels?.length ?? 0) +
  (filters.from?.length ?? 0) +
  (filters.mailboxes?.length ?? 0) +
  (filters.unread ? 1 : 0) +
  (filters.attachments ? 1 : 0) +
  (filters.after || filters.before ? 1 : 0);

/** `YYYY-MM-DD` for `days` ago, in the member's own time zone. */
export function daysAgo(days: number, now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
