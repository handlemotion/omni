import { type Mailbox, type Thread, ApiError } from "@omni/client";
import { router } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { ActionSheetIOS, Alert, StyleSheet } from "react-native";
import { IconImage, IconPaperclip, IconReply, IconReplyAll } from "@/components/icons.ts";
import { IconButton } from "@/components/ui/icon-button.tsx";
import { TextField } from "@/components/ui/text-field.tsx";
import {
  forwardStart,
  participantNames,
  replyStart,
  useSendForward,
  useSendNew,
  useSendReply,
} from "@/lib/compose.ts";
import {
  draftAttachments,
  originalAttachments,
  useComposeAttachments,
  type ComposeAttachment,
} from "@/lib/compose-attachments.ts";
import { useDraftOf, type ComposerDraft, type Draft, type DraftContent } from "@/lib/drafts.ts";
import { idempotencyKey } from "@/lib/ids.ts";
import { useMailboxes } from "@/lib/mail.ts";
import { currentWorkspaceId } from "@/lib/workspace-id.ts";
import { gutter, space, text as type } from "@/theme/tokens.ts";
import { AttachmentChips } from "./attachment-chips.tsx";
import { ComposePage } from "./compose-page.tsx";
import { FromPicker } from "./from-picker.tsx";
import { HeaderRow } from "./header-field.tsx";
import { Recipients, useRecipients } from "./recipients.tsx";

const BODY_MAX = 1_000_000;
const SUBJECT_MAX = 998;

const KINDS = {
  reply: { icon: IconReply, label: "Reply" },
  replyAll: { icon: IconReplyAll, label: "Reply all" },
} as const;
type Kind = keyof typeof KINDS;

function useSendKey() {
  const last = useRef<{ payload: string; key: string } | null>(null);
  return (payload: unknown) => {
    const json = JSON.stringify(payload);
    if (last.current?.payload !== json) last.current = { payload: json, key: idempotencyKey() };
    return last.current.key;
  };
}

type Files = ReturnType<typeof useComposeAttachments>;

function closeComposer(props: {
  dirty: boolean;
  files: Files;
  draft: ComposerDraft;
  content: DraftContent;
}) {
  const { dirty, files, draft, content } = props;
  if (!dirty) return router.back();
  const save = () => {
    if (files.list.some((one) => one.state === "uploading"))
      return Alert.alert("A file is still uploading");
    draft.save.mutate(
      { content, workspace: currentWorkspaceId() },
      {
        onSuccess: () => router.back(),
        onError: (error) => Alert.alert("Not saved", error.message),
      },
    );
  };
  const { resumed } = draft;
  Alert.alert(resumed ? "Save your changes?" : "Save as a draft?", undefined, [
    { text: "Save", onPress: save },
    {
      text: resumed ? "Discard changes" : "Discard",
      style: "destructive",
      onPress: () => router.back(),
    },
    { text: "Keep editing", style: "cancel" },
  ]);
}

const startOf = (draft: Draft | undefined) => ({
  text: draft?.bodyText ?? "",
  subject: draft?.subject ?? "",
  recipients: draft
    ? { to: listOf(draft.to), cc: listOf(draft.cc), bcc: listOf(draft.bcc) }
    : { to: [], cc: [] },
});
const listOf = (people: { address: string }[]) => people.map((one) => one.address);

function Body(props: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <TextField
      variant="bare"
      label={props.label}
      placeholder="Write…"
      multiline
      scrollEnabled={false}
      autoFocus={props.autoFocus}
      maxLength={BODY_MAX}
      value={props.value}
      onChangeText={props.onChange}
      containerStyle={styles.fill}
      style={styles.body}
    />
  );
}

function KindMenu({ kind, onChange }: { kind: Kind; onChange: (next: Kind) => void }) {
  const current = KINDS[kind];
  const ids = Object.keys(KINDS) as Kind[];
  return (
    <IconButton
      size="toolbar"
      tone="mutedForeground"
      icon={current.icon}
      label={`${current.label}, change`}
      onPress={() =>
        ActionSheetIOS.showActionSheetWithOptions(
          {
            options: [...ids.map((id) => KINDS[id].label), "Cancel"],
            cancelButtonIndex: ids.length,
          },
          (index) => {
            const next = ids[index];
            if (next && next !== kind) onChange(next);
          },
        )
      }
    />
  );
}

function Toolbar(props: { files: Files; kind?: ReactNode }) {
  return (
    <>
      <IconButton
        size="toolbar"
        tone="mutedForeground"
        icon={IconPaperclip}
        label="Attach file"
        onPress={props.files.attachFiles}
      />
      <IconButton
        size="toolbar"
        tone="mutedForeground"
        icon={IconImage}
        label="Attach photo"
        onPress={props.files.attachMedia}
      />
      {props.kind}
    </>
  );
}

function notSent(error: Error, sendAnyway?: () => void) {
  if (sendAnyway && error instanceof ApiError && error.status === 409) {
    Alert.alert("New message in this conversation", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Send anyway", onPress: sendAnyway },
    ]);
    return;
  }
  Alert.alert("Not sent", error.message);
}

const filesChanged = (files: Files, start: ComposeAttachment[]) =>
  files.list.length !== start.length || files.list.some((one, at) => one.key !== start[at]?.key);

const sendResumed = (draft: ComposerDraft, content: DraftContent, key: string) =>
  draft.send.mutate(
    { content, key, workspace: currentWorkspaceId() },
    { onSuccess: () => router.back(), onError: (error) => notSent(error) },
  );

/** The web's reply composer on its own page: the subject over To (Cc, Bcc), From, the reply and files. */
export function ReplyComposer(props: { thread: Thread; replyAll: boolean; draft?: Draft }) {
  const [resumed] = useState(props.draft);
  const [was] = useState(() => startOf(resumed));
  const [thread] = useState(props.thread);
  const [kind, setKind] = useState<Kind>(props.replyAll ? "replyAll" : "reply");
  const start = replyStart(thread, kind === "replyAll");
  const recipients = useRecipients(resumed ? was.recipients : start);
  const [names] = useState(() => participantNames(thread));
  const mailboxes = useMailboxes();
  const [kept] = useState(() => draftAttachments(resumed, thread));
  const files = useComposeAttachments(thread.mailboxId, kept);
  const [text, setText] = useState(was.text);
  const send = useSendReply();
  const keyFor = useSendKey();
  const message = start.message;
  const answered = resumed?.sourceMessageId ?? message?.id;
  const draft = useDraftOf(
    {
      mailboxId: thread.mailboxId,
      kind: "reply",
      threadId: thread.id,
      sourceMessageId: answered,
    },
    resumed,
  );
  const isSending = send.isPending || draft.send.isPending;
  const written = text.trim().length > 0;
  const dirty = text !== was.text || recipients.changed || filesChanged(files, kept);
  const content = {
    ...recipients.final,
    subject: start.subject,
    text,
    attachments: files.attachments,
  };
  const canSend =
    !!message &&
    recipients.final.to.length > 0 &&
    !recipients.unsendable &&
    written &&
    !files.pending &&
    !isSending;
  const close = () => closeComposer({ dirty, files, draft, content });
  const submit = (checkLatest: boolean) => {
    if (!message) return;
    const after = {
      onSuccess: () => router.back(),
      onError: (error: Error) => notSent(error, checkLatest ? () => submit(false) : undefined),
    };
    if (resumed) {
      const basedOnMessageId = checkLatest ? answered : undefined;
      const key = keyFor({ content, basedOnMessageId });
      draft.send.mutate({ content, basedOnMessageId, key, workspace: currentWorkspaceId() }, after);
      return;
    }
    const reply = {
      threadId: thread.id,
      messageId: message.id,
      replyAll: kind === "replyAll",
      text,
      attachments: files.attachments,
      ...recipients.final,
    };
    send.mutate(
      { ...reply, key: keyFor(reply), workspace: currentWorkspaceId(), checkLatest },
      after,
    );
  };
  return (
    <ComposePage
      title={start.subject || "Reply"}
      canSend={canSend}
      isSending={isSending || draft.save.isPending}
      onSend={() => submit(true)}
      onClose={close}
      toolbar={
        <Toolbar
          files={files}
          kind={
            <KindMenu
              kind={kind}
              onChange={(next) => {
                setKind(next);
                recipients.reset(replyStart(thread, next === "replyAll"));
              }}
            />
          }
        />
      }
    >
      <Recipients state={recipients} names={names} />
      <FromPicker
        mailboxes={mailboxes.data ?? []}
        value={thread.mailboxId}
        address={thread.mailboxAddress}
      />
      <Body label="Reply" value={text} onChange={setText} autoFocus />
      <AttachmentChips list={files.list} onRemove={files.remove} />
    </ComposePage>
  );
}

/**
 * The web's forward composer on its own page: the "Fwd:" subject over an empty To (Cc, Bcc), From, what
 * the person adds and the original's files (each can come off). The Worker quotes the original.
 */
export function ForwardComposer(props: { thread: Thread; draft?: Draft }) {
  const [resumed] = useState(props.draft);
  const [was] = useState(() => startOf(resumed));
  const [thread] = useState(props.thread);
  const [start] = useState(() => forwardStart(thread));
  const recipients = useRecipients(was.recipients);
  const [names] = useState(() => participantNames(thread));
  const mailboxes = useMailboxes();
  const [originals] = useState(() =>
    resumed
      ? draftAttachments(resumed, thread)
      : originalAttachments(start.message, thread.mailboxId),
  );
  const files = useComposeAttachments(thread.mailboxId, originals);
  const [text, setText] = useState(was.text);
  const send = useSendForward();
  const keyFor = useSendKey();
  const message = start.message;
  const draft = useDraftOf(
    {
      mailboxId: thread.mailboxId,
      kind: "forward",
      threadId: thread.id,
      sourceMessageId: message?.id,
    },
    resumed,
  );
  const isSending = send.isPending || draft.send.isPending;
  const dirty = text !== was.text || recipients.changed || filesChanged(files, originals);
  const content = {
    ...recipients.final,
    subject: start.subject,
    text,
    attachments: files.attachments,
  };
  const canSend =
    !!message &&
    recipients.final.to.length > 0 &&
    !recipients.unsendable &&
    !files.pending &&
    !isSending;
  const close = () => closeComposer({ dirty, files, draft, content });
  const submit = () => {
    if (!message) return;
    if (resumed) return sendResumed(draft, content, keyFor(content));
    const mail = {
      threadId: thread.id,
      messageId: message.id,
      text,
      attachments: files.attachments,
      ...recipients.final,
    };
    send.mutate(
      { ...mail, key: keyFor(mail), workspace: currentWorkspaceId() },
      { onSuccess: () => router.back(), onError: (error) => notSent(error) },
    );
  };
  return (
    <ComposePage
      title={start.subject || "Forward"}
      canSend={canSend}
      isSending={isSending || draft.save.isPending}
      onSend={submit}
      onClose={close}
      toolbar={<Toolbar files={files} />}
    >
      <Recipients state={recipients} names={names} autoFocus />
      <FromPicker
        mailboxes={mailboxes.data ?? []}
        value={thread.mailboxId}
        address={thread.mailboxAddress}
      />
      <Body label="Message" value={text} onChange={setText} />
      <AttachmentChips list={files.list} onRemove={files.remove} />
    </ComposePage>
  );
}

const firstFrom = (mailboxes: Mailbox[], wanted: string | undefined) =>
  (mailboxes.find((m) => m.id === wanted) ?? mailboxes[0])?.id ?? "";

/** The web's new-message composer on its own page: To (Cc, Bcc), From, Subject, the message, files. */
export function NewComposer(props: { mailboxes: Mailbox[]; mailboxId?: string; draft?: Draft }) {
  const { mailboxes } = props;
  const [resumed] = useState(props.draft);
  const [was] = useState(() => startOf(resumed));
  const recipients = useRecipients(was.recipients);
  const [subject, setSubject] = useState(was.subject);
  const [text, setText] = useState(was.text);
  const send = useSendNew();
  const keyFor = useSendKey();
  const [fromId, setFromId] = useState(
    () => resumed?.mailboxId ?? firstFrom(mailboxes, props.mailboxId),
  );
  const [kept] = useState(() => draftAttachments(resumed));
  const files = useComposeAttachments(fromId, kept);
  const draft = useDraftOf({ mailboxId: fromId, kind: "new" }, resumed);
  const isSending = send.isPending || draft.send.isPending;
  const { to } = recipients.final;
  const dirty =
    text !== was.text || subject !== was.subject || recipients.changed || filesChanged(files, kept);
  const content = {
    ...recipients.final,
    subject: subject.trim(),
    text,
    attachments: files.attachments,
  };
  const canSend =
    !!fromId && to.length > 0 && !recipients.unsendable && !files.pending && !isSending;
  const close = () => closeComposer({ dirty, files, draft, content });
  const submit = () => {
    if (resumed) return sendResumed(draft, content, keyFor(content));
    const mail = {
      mailboxId: fromId,
      subject: subject.trim(),
      text,
      attachments: files.attachments,
      ...recipients.final,
    };
    send.mutate(
      { ...mail, key: keyFor(mail), workspace: currentWorkspaceId() },
      { onSuccess: () => router.back(), onError: (error) => notSent(error) },
    );
  };
  return (
    <ComposePage
      canSend={canSend}
      isSending={isSending || draft.save.isPending}
      onSend={submit}
      onClose={close}
      toolbar={<Toolbar files={files} />}
    >
      <Recipients state={recipients} autoFocus={!resumed} />
      <FromPicker mailboxes={mailboxes} value={fromId} onChange={resumed ? undefined : setFromId} />
      <HeaderRow>
        <TextField
          variant="bare"
          label="Subject"
          placeholder="Subject"
          maxLength={SUBJECT_MAX}
          value={subject}
          onChangeText={setSubject}
          containerStyle={styles.fill}
          style={type.body}
        />
      </HeaderRow>
      <Body label="Message" value={text} onChange={setText} />
      <AttachmentChips list={files.list} onRemove={files.remove} />
    </ComposePage>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  body: { ...type.md, lineHeight: space(6), flex: 1, minHeight: space(24), padding: gutter },
});
