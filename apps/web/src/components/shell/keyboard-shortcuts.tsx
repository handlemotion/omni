import { useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { VisuallyHidden } from "react-aria-components/VisuallyHidden";
import { openCompose } from "@/hooks/use-compose-pane.ts";
import { useAnnouncement, useShortcut, useShortcutListener } from "@/hooks/use-shortcuts.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";

const ShortcutListDialog = lazy(() =>
  import("./shortcut-list-dialog.tsx").then((m) => ({ default: m.ShortcutListDialog })),
);

/**
 * The shell's keys: compose (Mail's only, see `place` in `lib/shortcuts.ts`), go-to and `?`. List
 * keys live on the thread list; `/` and ⌘K belong to the command menu. Mounted once by the
 * member shell.
 */
export function KeyboardShortcuts() {
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  const [help, setHelp] = useState(false);
  const [mounted, setMounted] = useState(false);
  useShortcutListener();
  useShortcut("compose", () => openCompose());
  useShortcut(
    "goInbox",
    () => void navigate({ to: "/$workspace/mail/inbox", params: { workspace } }),
  );
  useShortcut("help", () => {
    setMounted(true);
    setHelp(true);
  });

  return (
    <>
      {mounted && (
        <Suspense fallback={null}>
          <ShortcutListDialog isOpen={help} onOpenChange={setHelp} />
        </Suspense>
      )}
      <Announcer />
    </>
  );
}

function Announcer() {
  const message = useAnnouncement();
  return (
    <VisuallyHidden role="status" aria-live="polite">
      {message}
    </VisuallyHidden>
  );
}
