export * from "./storage.ts";
export * from "./storage-sync.ts";
export * from "./storage-live.ts";
export * from "./storage-history.ts";
export * from "./storage-teamspaces.ts";
export * from "./plans.ts";
export * from "./calendar.ts";
export * from "./invitations.ts";
export * from "./mail.ts";
export * from "./errors.ts";
export * from "./error-schemas.ts";
export * from "./mail-service.ts";
export * from "./helpdesk-realtime.ts";
export * from "./talk.ts";
export * from "./meetings.ts";
export * from "./desktop-recorder.ts";

/** What a module tells a workspace's open apps when its records change. */
export type ModuleChangedEvent =
  | import("./storage.ts").StorageChangedEvent
  | import("./calendar.ts").CalendarChangedEvent
  | import("./meetings.ts").MeetingsChangedEvent;
