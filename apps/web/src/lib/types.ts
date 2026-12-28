import type { Api } from "@omni/client";
import type { ListFilters } from "./thread-filters.ts";
import type { InferRequestType, InferResponseType } from "hono/client";

type ThreadListQuery = InferRequestType<Api["threads"]["$get"]>["query"];

export type Lane = NonNullable<ThreadListQuery["lane"]>;
export type ThreadView = NonNullable<ThreadListQuery["view"]>;

export const LANES = ["needs_reply", "waiting_on_them"] as const satisfies readonly Lane[];

type NoneMissing<Missing extends never> = Missing;
export type LanesListed = NoneMissing<Exclude<Lane, (typeof LANES)[number]>>;

export interface ThreadFilter extends ListFilters {
  mailboxes?: string[] | undefined;
  view: ThreadView;
  lane?: Lane | undefined;
  label?: string | undefined;
}

export type MailLabel = InferResponseType<Api["labels"]["$get"], 200>["labels"][number];

export type Forwarding = InferResponseType<Api["forwarding"]["$get"], 200>["mailboxes"][number];
export type ForwardScope = Forwarding["scope"];
