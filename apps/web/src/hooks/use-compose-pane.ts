import { useCallback, useEffect } from "react";
import type { ComposerFile } from "./use-compose.ts";

/** A sent message's content, handed back to a fresh composer when its send is undone. */
export interface NewMessageDraft {
  mailboxId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  html?: string;
  files: ComposerFile[];
}

let open = false;
let launch: (() => void) | undefined;
let draft: NewMessageDraft | undefined;
let addressedTo: string[] | undefined;

/** The shell's way to the compose page; mount once in the shell. */
export function useComposeLauncher(go: () => void) {
  useEffect(() => {
    launch = go;
    return () => {
      if (launch === go) launch = undefined;
    };
  }, [go]);
}

/** Marks the compose page as open while it is mounted, so a hand-back doesn't replace it. */
export function useComposePageOpen() {
  useEffect(() => {
    open = true;
    return () => {
      open = false;
    };
  }, []);
}

/** Opens new mail on its own page in Mail. */
export function useOpenCompose() {
  return useCallback(() => launch?.(), []);
}

/**
 * Opens the compose page again with an undone send's content. False while the page is already
 * open (a new message begun since): that one is kept, and the caller hands this one back another way.
 */
export function reopenCompose(content: NewMessageDraft) {
  if (open || !launch) return false;
  draft = content;
  launch();
  return true;
}

/** The handed-back draft, once, for the composer that opens with it. */
export function takeComposeDraft() {
  const taken = draft;
  draft = undefined;
  return taken;
}

/** Opens new mail addressed to `to`. False while the compose page is already open. */
export function openComposeTo(to: string[]) {
  if (open || !launch) return false;
  addressedTo = to;
  launch();
  return true;
}

/** The recipients new mail was opened for, once, for the composer that opens with them. */
export function takeComposeTo() {
  const taken = addressedTo;
  addressedTo = undefined;
  return taken;
}
