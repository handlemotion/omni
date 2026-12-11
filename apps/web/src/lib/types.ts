import type { Api } from "@omni/client";
import type { InferRequestType, InferResponseType } from "hono/client";

type ThreadListQuery = InferRequestType<Api["threads"]["$get"]>["query"];

/** Triage lane filter. `unsure` is AI triage below the auto-file confidence. */
export type Lane = NonNullable<ThreadListQuery["lane"]>;
/**
 * Which threads a list shows: `inbox` (not done, not in Later), `later`, `done`, `archive`, or
 * `all`. Not `queue`: the API still takes Later's old name from old tabs.
 */
export type ThreadView = Exclude<NonNullable<ThreadListQuery["view"]>, "queue">;

export const LANES = [
  "needs_reply",
  "waiting_on_them",
  "fyi",
  "noise",
  "unsure",
] as const satisfies readonly Lane[];

type NoneMissing<Missing extends never> = Missing;
export type LanesListed = NoneMissing<Exclude<Lane, (typeof LANES)[number]>>;

/** What a thread list shows. Absent `mailbox` means every mailbox the member can see. */
export interface ThreadFilter {
  view: ThreadView;
  mailbox?: string | undefined;
  lane?: Lane | undefined;
}

export type Forwarding = InferResponseType<Api["forwarding"]["$get"], 200>["mailboxes"][number];
export type ForwardScope = Forwarding["scope"];
