import { Link } from "expo-router";
import { IconDrafts } from "@/components/icons.ts";
import { InfiniteList } from "@/components/ui/infinite-list.tsx";
import { useDeleteDraft, useDrafts, type DraftSummary } from "@/lib/drafts.ts";
import { alertFailure } from "@/lib/thread-actions.ts";
import { currentWorkspaceId } from "@/lib/workspace-id.ts";
import { ThreadListSkeleton } from "./thread-list-skeleton.tsx";
import { ThreadRow } from "./thread-row.tsx";

/** The mail begun and not sent, last edited first. A tap goes on writing it; a long press can delete it. */
export function DraftList(props: { mailboxId: string | undefined; footerSpace?: number }) {
  const drafts = useDrafts(props.mailboxId);
  const remove = useDeleteDraft();
  return (
    <InfiniteList
      query={drafts}
      keyOf={(draft) => draft.id}
      icon={IconDrafts}
      empty="No drafts"
      skeleton={<ThreadListSkeleton />}
      footerSpace={props.footerSpace}
      renderItem={(draft) => (
        <Link href={{ pathname: "/mail/compose", params: { draft: draft.id } }} asChild>
          <Link.Trigger>
            <ThreadRow thread={rowOf(draft)} />
          </Link.Trigger>
          <Link.Menu>
            <Link.MenuAction
              icon="trash"
              destructive
              onPress={() =>
                remove.mutate(
                  { id: draft.id, workspace: currentWorkspaceId() },
                  { onError: (error) => alertFailure(error) },
                )
              }
            >
              Delete draft
            </Link.MenuAction>
          </Link.Menu>
        </Link>
      )}
    />
  );
}

const rowOf = (draft: DraftSummary) => ({
  sender: draft.to.map((one) => one.name || one.address).join(", ") || "(no recipient)",
  senderAddress: draft.to[0]?.address,
  subject: draft.subject || draft.threadSubject || "(no subject)",
  snippet: draft.bodyText.replace(/\s+/g, " ").trim().slice(0, 200),
  unread: false,
  lastMessageAt: draft.updatedAt,
  hasAttachments: draft.attachments.length > 0,
});
