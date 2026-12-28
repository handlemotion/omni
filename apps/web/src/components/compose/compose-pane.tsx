import { lazy, Suspense, useEffect } from "react";
import { useAccounts } from "@/hooks/use-accounts.ts";
import { closeCompose, useComposeWindow } from "@/hooks/use-compose-pane.ts";
import { useAllMailboxes } from "@/hooks/use-mail.ts";
import { useMember } from "@/hooks/use-session.ts";

const ComposeWindow = lazy(() =>
  import("./compose-window.tsx").then((m) => ({ default: m.ComposeWindow })),
);

function useComposeMailboxes() {
  const { member } = useMember();
  const all = useAllMailboxes().data ?? [];
  return [
    ...all.filter((m) => m.orgId === member.orgId),
    ...all.filter((m) => m.orgId !== member.orgId),
  ];
}

/**
 * New mail, in a window floating over the bottom right of the app (the whole screen on a phone):
 * the lists behind it stay usable. Mount once in the shell; `openCompose` opens it.
 */
export function ComposePane() {
  const open = useComposeWindow();
  const mailboxes = useComposeMailboxes();
  const { shown } = useAccounts();
  useEffect(() => () => closeCompose(), []);
  if (!open) return null;
  const { start } = open;
  const asked = start.draft?.mailboxId ?? start.restored?.mailboxId ?? start.mailboxId;
  const mailboxId = [asked, shown[0]?.id].find((id) => mailboxes.some((m) => m.id === id));
  const from = mailboxId ?? mailboxes[0]?.id;
  if (!from) return null;
  return (
    <Suspense fallback={null}>
      <ComposeWindow
        key={open.id}
        id={open.id}
        start={start}
        size={open.size}
        asked={open.asked}
        mailboxId={from}
        mailboxes={mailboxes}
      />
    </Suspense>
  );
}
