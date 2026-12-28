import type { Api } from "@omni/client";
import type { ListFilters } from "./thread-filters.ts";
import type { InferRequestType, InferResponseType } from "hono/client";

type ThreadListQuery = InferRequestType<Api["threads"]["$get"]>["query"];

/** Triage lane filter. `unsure` is AI triage below the auto-file confidence. */
export type Lane = NonNullable<ThreadListQuery["lane"]>;
/**
 * Which threads a list shows: `inbox`, `archive`, `all`, `sent`, `trash` or `spam`. Not
 * `queue`, `later` or `done`: the API keeps those only for older iOS builds.
 */
export type ThreadView = Exclude<NonNullable<ThreadListQuery["view"]>, "queue" | "later" | "done">;

export const LANES = [
  "needs_reply",
  "waiting_on_them",
  "fyi",
  "noise",
  "unsure",
] as const satisfies readonly Lane[];

type NoneMissing<Missing extends never> = Missing;
export type LanesListed = NoneMissing<Exclude<Lane, (typeof LANES)[number]>>;

/** What a thread list shows, from every mailbox the member can see or only `mailboxes`. */
export interface ThreadFilter extends ListFilters {
  /** The mailboxes shown (`mailboxes.id`), while some are left out in the top bar. */
  mailboxes?: string[] | undefined;
  view: ThreadView;
  /** An AI label (a triage lane). */
  lane?: Lane | undefined;
  /** One of the member's own labels, by id. */
  label?: string | undefined;
}

/** A label in the sidebar and on rows: an AI label (its id is the lane) or one of the member's. */
export type MailLabel = InferResponseType<Api["labels"]["$get"], 200>["labels"][number];

export type Forwarding = InferResponseType<Api["forwarding"]["$get"], 200>["mailboxes"][number];
export type ForwardScope = Forwarding["scope"];
