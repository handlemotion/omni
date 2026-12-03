/** Every query key in the app, in one place, so invalidation can't miss one. */
export const keys = {
  workspaces: () => ["workspaces"] as const,
  mailboxes: () => ["mailboxes"] as const,
  counts: () => ["counts"] as const,
  threads: (page: string, mailboxId: string | undefined) =>
    ["threads", page, mailboxId ?? "all"] as const,
  thread: (threadId: string) => ["thread", threadId] as const,
  /** A shared inbox's conversation state (status, assignee, priority, tags) for one thread. */
  conversation: (threadId: string) => ["conversation", threadId] as const,
  assignees: (mailboxId: string) => ["assignees", mailboxId] as const,
  tags: (mailboxId: string) => ["tags", mailboxId] as const,
  drive: (page: string, folderId?: string) => ["drive", page, folderId ?? "root"] as const,
  driveTeamspaces: () => ["drive", "teamspaces"] as const,
  driveRecent: () => ["drive", "recent"] as const,
  /**
   * A Drive file's local copy, and its text, per version: outside `["drive"]`, so a change in
   * Drive (a rename, an upload) never cancels or repeats a download in flight.
   */
  fileCopy: (fileId: string, version: string) => ["drive-file", "copy", fileId, version] as const,
  fileText: (fileId: string, version: string) => ["drive-file", "text", fileId, version] as const,
  fileCardText: (fileId: string, version: string) =>
    ["drive-file", "card-text", fileId, version] as const,
  storageHeaders: () => ["storage-headers"] as const,
  /** One kind's lists (`companies`, `people`, `deals`), each order and filter apart. */
  me: () => ["me"] as const,
  /** The workspace's plan (`{ enabled: false }` without billing). */
  billing: () => ["billing"] as const,
  /** Where workspace setup stands, and whether you may start another workspace. */
  onboarding: () => ["onboarding"] as const,
  /** Everything Drive caches, to ask it all again after a change. */
  driveAll: () => ["drive"] as const,
  driveNode: (nodeId: string) => ["drive", "node", nodeId] as const,
  driveSharing: (nodeId: string) => ["drive", "sharing", nodeId] as const,
  driveVersions: (nodeId: string) => ["drive", "versions", nodeId] as const,
  /** Prefixes, for invalidating a whole module at once. */
  threadLists: () => ["threads"] as const,
  threadDetails: () => ["thread"] as const,
  conversations: () => ["conversation"] as const,
  /** Your notifications: every list (all, unread only). */
  notifications: () => ["notifications"] as const,
  notificationList: (unread: boolean) => ["notifications", { unread }] as const,
  senderLogo: (who: string) => ["sender-logo", who] as const,
  search: (q: string) => ["search", q] as const,
  driveSearch: (q: string) => ["drive", "search", q] as const,
  /** A `/s/<shareId>` link, as the person opened it: outside `["drive"]`, it is no workspace's. */
  driveLinkAll: (shareId: string) => ["drive-link", shareId] as const,
  driveLink: (shareId: string, node?: string) => ["drive-link", shareId, node ?? "root"] as const,
  attachmentFile: (attachmentId: string) => ["attachment", attachmentId] as const,
};
