/** Every query key in the app, in one place, so invalidation can't miss one. */
export const keys = {
  workspaces: () => ["workspaces"] as const,
  mailboxes: () => ["mailboxes"] as const,
  counts: () => ["counts"] as const,
  threads: (page: string, mailboxId: string | undefined, label?: string) =>
    ["threads", page, mailboxId ?? "all", ...(label ? [label] : [])] as const,
  drafts: (mailboxId: string | undefined) => ["drafts", mailboxId ?? "all"] as const,
  draftLists: () => ["drafts"] as const,
  draft: (id: string) => ["draft", id] as const,
  labels: () => ["labels"] as const,
  thread: (threadId: string) => ["thread", threadId] as const,
  storageHeaders: () => ["storage-headers"] as const,
  /** The workspace's plan (`{ enabled: false }` without billing). */
  billing: () => ["billing"] as const,
  /** Where workspace setup stands, and whether you may start another workspace. */
  onboarding: () => ["onboarding"] as const,
  /** Prefixes, for invalidating a whole module at once. */
  threadLists: () => ["threads"] as const,
  threadDetails: () => ["thread"] as const,
  senderLogo: (who: string) => ["sender-logo", who] as const,
  search: (q: string) => ["search", q] as const,
  /** A `/s/<shareId>` link, as the person opened it: it is no workspace's. */
  driveLinkAll: (shareId: string) => ["drive-link", shareId] as const,
  driveLink: (shareId: string, node?: string) => ["drive-link", shareId, node ?? "root"] as const,
  attachmentFile: (attachmentId: string) => ["attachment", attachmentId] as const,
};
