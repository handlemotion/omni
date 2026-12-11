import { useRouter, useSearch } from "@tanstack/react-router";
import { useCallback } from "react";
import { useComposeLauncher } from "@/hooks/use-compose-pane.ts";
import { useAllMailboxes } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { withMailbox, workspaceHref } from "@/lib/workspaces.ts";

/**
 * Every address you can send from, the active workspace's first: without a chosen mailbox the
 * composer sends from the first one, and that must not be another workspace's address.
 */
export function useComposeMailboxes() {
  const { member } = useMember();
  const all = useAllMailboxes().data ?? [];
  return [
    ...all.filter((m) => m.orgId === member.orgId),
    ...all.filter((m) => m.orgId !== member.orgId),
  ];
}

/** Where new mail opens: Mail's compose page, from the mailbox shown. */
export function useComposeHref() {
  const workspace = useWorkspaceSlug();
  const { mailbox } = useSearch({ strict: false }) as { mailbox?: string };
  return workspaceHref(workspace, withMailbox("/mail/compose", mailbox));
}

/** Points `useOpenCompose` and the compose hand-backs at the compose page. Mount once in the shell. */
export function ComposeLauncher() {
  const router = useRouter();
  const href = useComposeHref();
  const go = useCallback(() => void router.navigate({ href }), [router, href]);
  useComposeLauncher(go);
  return null;
}
