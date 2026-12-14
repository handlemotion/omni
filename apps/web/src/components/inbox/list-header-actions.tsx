import { useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { IconArrowRotateClockwise, IconMailOpen } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useMarkAllRead } from "@/hooks/use-mail-actions.ts";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { keys } from "@/lib/query-keys.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";
import type { ThreadFilter } from "@/lib/types.ts";

/** An icon action in the list's header, the reader's toolbar size, with its tooltip. */
export function HeaderAction(props: {
  label: string;
  shortcut?: Parameters<typeof ariaKeyShortcuts>[0];
  isDisabled?: boolean;
  isPending?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={props.label}
        aria-keyshortcuts={props.shortcut && ariaKeyShortcuts(props.shortcut)}
        isDisabled={props.isDisabled}
        isPending={props.isPending}
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}

/** Fetches everything on screen again: the lists, the open thread, the counts. */
export function ReloadAction() {
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  return (
    <HeaderAction
      label="Reload"
      isPending={pending}
      onPress={() => {
        setPending(true);
        void client
          .refetchQueries({
            type: "active",
            predicate: (query) => query.queryKey[1] !== keys.local()[1],
          })
          .finally(() => setPending(false));
      }}
    >
      <IconArrowRotateClockwise />
    </HeaderAction>
  );
}

/**
 * Marks every unread thread in this list read, as its filter has it: the loaded rows and the
 * ones not loaded yet. Off when nothing loaded is unread and the list has no more to load.
 */
export function MarkAllReadAction(props: {
  filter: ThreadFilter;
  threads: { id: string; unread: boolean }[];
  hasMore: boolean;
}) {
  const { mutate, isPending } = useMarkAllRead();
  const threadIds = props.threads.filter((t) => t.unread).map((t) => t.id);
  const enabled = !isPending && (threadIds.length > 0 || props.hasMore);
  const run = () => mutate({ filter: props.filter, threadIds });
  useShortcut("readAll", run, enabled);
  return (
    <Button
      intent="outline"
      size="sm"
      aria-keyshortcuts={ariaKeyShortcuts("readAll")}
      isDisabled={!enabled}
      onPress={run}
    >
      <IconMailOpen />
      Mark all as read
    </Button>
  );
}
