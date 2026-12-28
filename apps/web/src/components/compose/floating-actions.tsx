import type { Thread } from "@omni/client";
import type { ReactNode } from "react";
import { IconCheck, IconCopy } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { useClipboard } from "@/hooks/use-clipboard";
import { useComposerState } from "./composer-state.tsx";

const FLOAT = "shadow-(--shadow-overlay)";

/**
 * Copy code, at the reading pane's bottom right, when Decision 2 verified a one-time sign-in or
 * security code on the open thread's latest email: nobody answers those. Every other thread has
 * nothing here; each message carries its own Reply and Forward. Gone while a composer is open.
 */
export function FloatingCopyCode({ thread, messageId }: { thread: Thread; messageId?: string }) {
  const composer = useComposerState();
  const latest = thread.messages.find((m) => m.id === messageId) ?? thread.messages.at(-1);
  const composing = composer.email;
  const code = latest && !latest.fromTeam ? latest.verificationCode : null;
  if (!code || composing) return null;
  return (
    <Floating>
      <CopyCode code={code} />
    </Floating>
  );
}

function CopyCode({ code }: { code: string }) {
  const { copy, copied } = useClipboard();
  return (
    <Button intent="primary" size="md" className={FLOAT} onPress={() => copy(code)}>
      {copied ? <IconCheck /> : <IconCopy />}
      Copy code
    </Button>
  );
}

function Floating({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute end-5 bottom-full z-20 mb-5 flex gap-2 *:pointer-events-auto">
      {children}
    </div>
  );
}
