import { IconEmail } from "@/components/icons/sidebar";
import { CommandDetail, CommandGroup, CommandItem } from "@/components/ui/command";
import type { MailHit } from "@/hooks/use-command-search.ts";

/** Mail matched on subject and sender. */
export function MessageGroup(props: {
  heading: string;
  threads: readonly MailHit[];
  onOpen: (threadId: string) => void;
}) {
  if (!props.threads.length) return null;
  return (
    <CommandGroup heading={props.heading}>
      {props.threads.map((thread) => (
        <CommandItem
          key={thread.id}
          value={`thread:${thread.id}`}
          keywords={[thread.subject, thread.sender]}
          onSelect={() => props.onOpen(thread.id)}
        >
          <IconEmail />
          <span className="min-w-0 truncate">{thread.subject || "(no subject)"}</span>
          <CommandDetail>{thread.sender}</CommandDetail>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}
