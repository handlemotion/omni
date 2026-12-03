import { fileType, type ThreadSummary } from "@omni/client";
import { isOmniDoc } from "@omni/docs/file";
import { Skeleton, SkeletonBox } from "skullet/react";
import { IconEmail } from "@/components/icons/sidebar";
import { FileGlyph } from "@/components/storage/file-glyph.tsx";
import { CommandDetail, CommandGroup, CommandItem } from "@/components/ui/command";
import type { CommandHits, FileHit } from "@/hooks/use-command-search.ts";
import { senderLabel } from "@/lib/threads.ts";

/**
 * The records each pill shows. Before a query, Mail's pill lists the inbox; after one, mail found
 * anywhere.
 */
export function RecordGroups(props: {
  show: { files: boolean; pages: boolean; messages: boolean };
  query: string;
  hits: CommandHits;
  inbox: readonly ThreadSummary[];
  onNode: (node: FileHit) => void;
  onPath: (path: string) => void;
  onThread: (threadId: string) => void;
}) {
  const { show, hits } = props;
  return (
    <>
      {show.files && (
        <FileGroup
          nodes={hits.files.filter((node) => !isOmniDoc(node.mimeType))}
          onOpen={props.onNode}
        />
      )}
      {show.pages && (
        <FileGroup
          heading="Pages"
          nodes={hits.files.filter((node) => isOmniDoc(node.mimeType))}
          onOpen={props.onNode}
        />
      )}
      {show.messages && (
        <MessageGroup
          heading={props.query ? "Mail" : "Inbox"}
          threads={props.query ? hits.threads : props.inbox}
          onOpen={props.onThread}
        />
      )}
    </>
  );
}

const nodeKind = (node: FileHit) =>
  node.kind === "folder" ? "folder" : fileType(node.name, node.mimeType).kind;

/** Files and folders by name; each opens its folder, a file in the folder's preview. */
export function FileGroup(props: {
  nodes: FileHit[];
  heading?: string;
  onOpen: (node: FileHit) => void;
}) {
  if (!props.nodes.length) return null;
  return (
    <CommandGroup heading={props.heading ?? "Files"}>
      {props.nodes.map((node) => (
        <CommandItem
          key={node.id}
          value={`node:${node.id}`}
          keywords={[node.name]}
          onSelect={() => props.onOpen(node)}
        >
          <FileGlyph kind={nodeKind(node)} />
          <span className="min-w-0 truncate">{node.name}</span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}

/** Mail matched on subject and sender. */
export function MessageGroup(props: {
  heading: string;
  threads: readonly ThreadSummary[];
  onOpen: (threadId: string) => void;
}) {
  if (!props.threads.length) return null;
  return (
    <CommandGroup heading={props.heading}>
      {props.threads.map((thread) => {
        const sender = senderLabel(thread);
        return (
          <CommandItem
            key={thread.id}
            value={`thread:${thread.id}`}
            keywords={[thread.subject, sender]}
            onSelect={() => props.onOpen(thread.id)}
          >
            <IconEmail />
            <span className="min-w-0 truncate">{thread.subject || "(no subject)"}</span>
            <CommandDetail>{sender}</CommandDetail>
          </CommandItem>
        );
      })}
    </CommandGroup>
  );
}

/** What the list shows while the server looks for names nothing on hand matched. */
export function ResultBones() {
  return (
    <Skeleton
      loading
      label="Searching"
      skeleton={
        <div className="flex flex-col gap-1 px-2">
          {Array.from({ length: 3 }, (_, i) => (
            <SkeletonBox key={i} width="100%" height={36} radius="var(--radius-lg)" />
          ))}
        </div>
      }
    >
      {null}
    </Skeleton>
  );
}
