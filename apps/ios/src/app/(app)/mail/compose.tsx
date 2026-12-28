import { ComposeFrame } from "@/components/compose/compose-page.tsx";
import { router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";
import { ForwardComposer, NewComposer, ReplyComposer } from "@/components/compose/composer.tsx";
import { IconInbox } from "@/components/icons.ts";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { Skeleton } from "@/components/ui/skeleton.tsx";
import { useDraft, type Draft } from "@/lib/drafts.ts";
import { useMailboxes, useThread } from "@/lib/mail.ts";
import { gutter, space } from "@/theme/tokens.ts";

/**
 * Writing mail, on a full page: a reply to `threadId` (to everyone on it with `all=1`, or a forward
 * of it with `forward=1`), a `draft` to go on with, else new mail from `mailbox` or the first one here.
 */
export default function Compose() {
  const { threadId, all, forward, mailbox, draft } = useLocalSearchParams<{
    draft?: string;
    threadId?: string;
    all?: string;
    forward?: string;
    mailbox?: string;
  }>();
  if (draft) return <Resumed id={draft} />;
  if (threadId && forward === "1") return <Forward threadId={threadId} />;
  return threadId ? (
    <Reply threadId={threadId} replyAll={all === "1"} />
  ) : (
    <New mailboxId={mailbox} />
  );
}

function Resumed({ id }: { id: string }) {
  const draft = useDraft(id);
  if (!draft.data) return <Pending failed={draft.isError} />;
  const { kind, threadId, cc } = draft.data;
  if (kind === "forward" && threadId) return <Forward threadId={threadId} draft={draft.data} />;
  if (kind === "reply" && threadId)
    return <Reply threadId={threadId} replyAll={cc.length > 0} draft={draft.data} />;
  return <New draft={draft.data} />;
}

function Reply(props: { threadId: string; replyAll: boolean; draft?: Draft }) {
  const thread = useThread(props.threadId);
  if (thread.data)
    return <ReplyComposer thread={thread.data} replyAll={props.replyAll} draft={props.draft} />;
  return <Pending failed={thread.isError} />;
}

function Forward(props: { threadId: string; draft?: Draft }) {
  const thread = useThread(props.threadId);
  if (thread.data) return <ForwardComposer thread={thread.data} draft={props.draft} />;
  return <Pending failed={thread.isError} />;
}

function New(props: { mailboxId?: string; draft?: Draft }) {
  const mailboxes = useMailboxes();
  if (mailboxes.data?.length)
    return (
      <NewComposer mailboxes={mailboxes.data} mailboxId={props.mailboxId} draft={props.draft} />
    );
  return <Pending failed={mailboxes.isError || mailboxes.data?.length === 0} />;
}

function Pending({ failed }: { failed: boolean }) {
  return (
    <ComposeFrame onClose={() => router.back()}>
      {failed ? (
        <EmptyState icon={IconInbox} title="Can't write mail here" />
      ) : (
        <View style={styles.pending}>
          <Skeleton width="70%" height={20} />
          <Skeleton width="50%" height={20} />
          <Skeleton width="90%" height={20} />
        </View>
      )}
    </ComposeFrame>
  );
}

const styles = StyleSheet.create({
  pending: { padding: gutter, gap: space(5) },
});
