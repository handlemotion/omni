export { memberMail, userMail, type MemberQueries } from "./mail/queries.ts";
export { resolveThreadSessionMember } from "./mail/member-lookup.ts";
export {
  TRIAGE_AUTO_FILE_CONFIDENCE,
  LANES,
  type Lane,
  THREAD_VIEWS,
  type ThreadView,
  type ThreadCursor,
} from "./mail/inbox-views.ts";
export type { Participant } from "./mail/grants.ts";
export {
  type ChangeFailure,
  type ChangeResult,
  type ConversationChange,
  type ConversationRow,
  type Executor,
  type NotificationKind,
  PRIORITIES,
  type Priority,
  type Status,
} from "./mail/conversation-core.ts";
export {
  createThread,
  findThreadByProviderId,
  claimProviderThread,
  findThreadByMessageIds,
  upsertMessage,
  refreshListUnsubscribe,
  upsertFolder,
  type MailActionRequest,
  enqueueAction,
  claimActions,
  completeAction,
} from "./mail/writers.ts";
export {
  listServiceMailboxes,
  findMailbox,
  setMailboxStatus,
  findMemberByEmail,
  findMailboxByAddress,
  saveMailbox,
  mailboxOwnerIds,
  findGmailMailboxes,
  findMicrosoftMailboxes,
  findIcloudMailboxes,
  findOrgMailboxById,
  deleteMailbox,
} from "./mail/mailbox-registry.ts";
export {
  replaceFolders,
  getFolderPosition,
  saveFolderPosition,
  folderLocations,
  hasLocation,
  findFolder,
  addLocation,
  setLocationFlags,
  removeLocations,
  reconcileFolder,
  resetFolder,
} from "./mail/folder-sync.ts";
export {
  findMessageByHeader,
  threadsByMessageIds,
  threadReferencing,
  threadsReplyingTo,
  subjectThreadCandidates,
  messageThread,
  moveMessageToThread,
} from "./mail/threading.ts";
export {
  orphanedMessages,
  pruneMessages,
  pendingNotifications,
  markNotified,
} from "./mail/message-lifecycle.ts";
export {
  sendAttachmentFiles,
  nextActionDue,
  markActionSmtpAccepted,
  rescheduleAction,
  deferAction,
} from "./mail/outbox.ts";
export { replaceMailboxCredentials } from "./mail/mailbox-credentials.ts";
export { type MergedThreads, mergeThreads } from "./mail/thread-merge.ts";
export { pendingMailEventRows, deletePendingMailEvents } from "./mail/pending-mail-events.ts";
export { mailboxAudience, prunePushTokens, pushTokensFor } from "./mail/system.ts";
export {
  listMemberMailboxes,
  threadActionTargets,
  setThreadArchived,
  findMemberAttachmentByHash,
  findMemberAttachment,
  findMemberMessageHtml,
  resortThread,
} from "./mail/member-mail.ts";
export { mailObjectKeys } from "./schema/mail/messages.ts";
export {
  listLabels,
  createLabel,
  updateLabel,
  deleteLabel,
  setThreadLabel,
  getLabelForBackfill,
  threadsForLabelBackfill,
  type LabelWrite,
} from "./mail/labels.ts";
export {
  addAiLabels,
  addAiLabelToThreads,
  labelsForAi,
  listThreadsToRecheck,
  loadThreadForAi,
  markThreadArchived,
  saveTriage,
  saveSummary,
  addAiUsage,
  markTriagePaused,
  threadSpamTargets,
} from "./mail/ai-jobs.ts";
export { type MessageFilters, type ThreadFilters } from "./mail/thread-filters.ts";
export {
  placeForAddress,
  type MisplacedMailbox,
  listMisplacedMailboxes,
  hasUnsyncedWork,
  firstSyncDone,
  carryThreadState,
} from "./mail/placement.ts";
export { mailboxCount } from "./mail/mailbox-count.ts";
export {
  addMailboxMember,
  backfillMailboxTeams,
  ensureMailboxTeam,
  listMailboxMembers,
  removeMailboxMember,
  syncTeamMailboxAccess,
  teamMailbox,
  type MailboxMembersActor,
  type MailboxMembershipResult,
} from "./mail/mailbox-teams.ts";
export { listWorkspaceMailboxes, mailboxAtAddress, orgMember } from "./mail/workspace-mailboxes.ts";
export {
  listWorkspaceMembers,
  memberInboxCount,
  hasSharedGrant,
  membersStrandedWithout,
} from "./mail/workspace-members.ts";
export {
  type InboxAuditAction,
  recordInboxEvent,
  listInboxEvents,
  type OrphanResult,
  giveOrphanedInbox,
  shareOrphanedInbox,
  reserveInvitationInbox,
  claimInvitationInboxes,
} from "./mail/inbox-admin.ts";
export {
  memberMailbox,
  senderIdentity,
  newUploadId,
  uploadKey,
  createUpload,
  memberUpload,
  deleteUnsentUpload,
  enqueueSendWithAttachments,
  takeExpiredUploads,
  memberSignatures,
  setSignature,
  deleteSignature,
} from "./mail/compose.ts";
export {
  listCannedReplies,
  getCannedReply,
  type CannedReplyScope,
  type CannedReplyWriteError,
  createCannedReply,
  updateCannedReply,
  deleteCannedReply,
  templateContext,
} from "./mail/library.ts";
export { recordCustomer, searchCustomers, customerProfile } from "./mail/customers.ts";
export { newArrivals, newArrivalPreviews, type MailArrivalPreview } from "./mail/arrivals.ts";
export {
  undoSendSeconds,
  cancelSend,
  listDrafts,
  getDraft,
  createDraft,
  saveDraft,
  deleteDraft,
  memberSendByKey,
} from "./mail/drafts.ts";
export { applyAgentReply } from "./mail/conversations.ts";
export { applyInboundMessage, type InboundResult } from "./mail/conversation-inbound.ts";
export { discardedConversations, resolveDiscarded } from "./mail/conversation-sweeps.ts";
export { enqueueHandoff } from "./mail/handoff.ts";
export {
  forwardTarget,
  forwardCopySource,
  enqueueForwardCopies,
  forwardingFor,
} from "./mail/forwarding.ts";
export { setInboxNames, mailboxSenderName } from "./mail/mailbox-label.ts";
export { recordDeadLetter, listDeadLetters } from "./mail/dead-letters.ts";
export {
  orgHasMailbox,
  countMailboxesOnDomain,
  findOrgMailbox,
  mailboxesOpenTo,
  omniHostedAddresses,
} from "./mail/for-platform.ts";
export { recordUnsubscribe } from "./mail/unsubscribes.ts";
export {
  indexParticipants,
  participantsOf,
  PARTICIPANT_BATCH,
  PARTICIPANT_SETTLE_MS,
} from "./mail/thread-participants.ts";
export { THREADS_WITH_MAX, type ThreadsWithOptions, type ThreadWith } from "./mail/threads-with.ts";
export { replyHeadersOf } from "./mail/message-headers.ts";
export {
  transferConnectedMailbox,
  transferDomainMailboxes,
  type TransferConnectedMailboxResult,
  type TransferMailboxesResult,
} from "./mail/transfer.ts";
