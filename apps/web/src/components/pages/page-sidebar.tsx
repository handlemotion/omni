import { fileType } from "@omni/client";
import { isOmniDoc } from "@omni/docs/file";
import type { Editor } from "@tiptap/core";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  IconChecklist,
  IconChevronLeft,
  IconFileTextFilled,
  IconOutline,
  IconPaperclip,
} from "@/components/icons/central";
import { SidebarTreeBones } from "@/components/shell/sidebar-tree-row";
import { Checkbox, CheckboxField } from "@/components/ui/checkbox";
import { SidebarItem, SidebarLabel, SidebarSection } from "@/components/ui/sidebar";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useOptimisticSearch } from "@/hooks/use-optimistic-search.ts";
import { useStorageList, useTeamspaceName } from "@/hooks/use-storage.ts";
import { useWorkspacePaths } from "@/hooks/use-workspaces.ts";
import { driveOf, pagePath, type StorageNode } from "@/lib/storage.ts";
import { FileGlyph } from "../storage/file-glyph.tsx";
import {
  scrollToBlock,
  toggleTask,
  useDocMarks,
  useOpenEditor,
  useReadingHeading,
  type DocHeading,
  type DocTask,
} from "./open-page.ts";

/** Where the home opens on one space's pages, or on all of them. */
export const homePath = (teamspaceId?: string) =>
  teamspaceId ? `/pages?space=${encodeURIComponent(teamspaceId)}` : "/pages";

const TABS = [
  { id: "contents", label: "Contents", icon: IconOutline },
  { id: "tasks", label: "Tasks", icon: IconChecklist },
  { id: "attachments", label: "Attachments", icon: IconPaperclip },
] as const;

const tabOf = (view: string | undefined) =>
  view === "tasks" || view === "attachments" ? view : "contents";

/**
 * The sidebar while a page is open: the way back to its space, then the page's contents (its
 * headings and subpages), its to-dos, or its attachments, one tab at a time. `fallback` is the
 * home's sidebar, for a folder that turns out not to be a page.
 */
export function PageSidebar(props: {
  pageId: string;
  mailbox: string | undefined;
  fallback: ReactNode;
}) {
  const list = useStorageList({ parentId: props.pageId });
  const node = list.folder?.node;
  const [view, setView] = useOptimisticSearch("view");
  const tab = tabOf(view);
  const editor = useOpenEditor(props.pageId);
  if (node && !isOmniDoc(node.mimeType)) return props.fallback;
  return (
    <>
      <SidebarSection>
        <BackRow node={node} mailbox={props.mailbox} />
      </SidebarSection>
      <ToggleGroup
        aria-label="Page sidebar"
        size="sq-sm"
        disallowEmptySelection
        selectedKeys={[tab]}
        onSelectionChange={(keys) => {
          const [next] = [...keys];
          if (next) setView(next === "contents" ? null : String(next), true);
        }}
        className="grid grid-cols-3 rounded-lg bg-shell-hover [--toggle-selected-bg:var(--sidebar-accent)]! *:w-full!"
      >
        {TABS.map((each) => (
          <TooltipTrigger key={each.id} delay={400}>
            <ToggleGroupItem id={each.id} aria-label={each.label}>
              <each.icon />
            </ToggleGroupItem>
            <Tooltip>{each.label}</Tooltip>
          </TooltipTrigger>
        ))}
      </ToggleGroup>
      {list.isPending ? (
        <SidebarTreeBones depth={0} />
      ) : tab === "contents" ? (
        <Contents editor={editor} nodes={list.nodes} mailbox={props.mailbox} />
      ) : tab === "tasks" ? (
        <Tasks editor={editor} />
      ) : (
        <Attachments nodes={list.nodes} />
      )}
    </>
  );
}

function BackRow(props: { node: StorageNode | undefined; mailbox: string | undefined }) {
  const { href } = useWorkspacePaths();
  const teamspaceId = props.node?.teamspaceId ?? undefined;
  const space = useTeamspaceName(teamspaceId);
  const path = homePath(teamspaceId);
  const mail = props.mailbox
    ? `${path.includes("?") ? "&" : "?"}mailbox=${encodeURIComponent(props.mailbox)}`
    : "";
  const label = space ?? "All Pages";
  return (
    <SidebarItem href={href(path + mail)} tooltip={label}>
      <IconChevronLeft className="size-icon" />
      <SidebarLabel>{label}</SidebarLabel>
    </SidebarItem>
  );
}

const INDENT = { 1: 8, 2: 20, 3: 32 } as const;

function Contents(props: {
  editor: Editor | null;
  nodes: StorageNode[];
  mailbox: string | undefined;
}) {
  const { editor } = props;
  const { headings } = useDocMarks(editor);
  const reading = useReadingHeading(editor, headings);
  const pages = props.nodes.filter((node) => isOmniDoc(node.mimeType));
  return (
    <>
      <SidebarSection label="Contents">
        {headings.length === 0 && <Empty>No headings</Empty>}
        {headings.map((heading) => (
          <HeadingRow
            key={heading.pos}
            heading={heading}
            isReading={heading.pos === reading}
            onPress={() => editor && scrollToBlock(editor, heading.pos)}
          />
        ))}
      </SidebarSection>
      {pages.length > 0 && <Subpages pages={pages} mailbox={props.mailbox} />}
    </>
  );
}

function HeadingRow(props: { heading: DocHeading; isReading: boolean; onPress: () => void }) {
  const { heading } = props;
  return (
    <SidebarItem
      onPress={props.onPress}
      isCurrent={props.isReading}
      aria-current={props.isReading ? "location" : undefined}
      style={{ paddingInlineStart: INDENT[heading.level] }}
      className={props.isReading ? undefined : "text-muted-foreground hover:text-foreground"}
    >
      <SidebarLabel>{heading.text}</SidebarLabel>
    </SidebarItem>
  );
}

function Subpages(props: { pages: StorageNode[]; mailbox: string | undefined }) {
  const { href } = useWorkspacePaths();
  const mail = props.mailbox ? `?mailbox=${encodeURIComponent(props.mailbox)}` : "";
  return (
    <SidebarSection label="Pages">
      {props.pages.map((node) => (
        <SidebarItem key={node.id} href={href(pagePath(driveOf(node), node.id) + mail)}>
          <IconFileTextFilled className="size-icon" />
          <SidebarLabel>{node.name}</SidebarLabel>
        </SidebarItem>
      ))}
    </SidebarSection>
  );
}

function Tasks(props: { editor: Editor | null }) {
  const { editor } = props;
  const { tasks } = useDocMarks(editor);
  const done = tasks.filter((task) => task.checked).length;
  return (
    <SidebarSection label={tasks.length ? `Tasks · ${done}/${tasks.length}` : "Tasks"}>
      {tasks.length === 0 && <Empty>No tasks</Empty>}
      {tasks.map((task) => (
        <TaskRow key={task.pos} task={task} editor={editor} />
      ))}
    </SidebarSection>
  );
}

function TaskRow(props: { task: DocTask; editor: Editor | null }) {
  const { task, editor } = props;
  const label = task.text || "Untitled task";
  return (
    <div className="flex min-w-0 items-center ps-2 [--control-bg:var(--color-background)]">
      <CheckboxField
        aria-label={`Complete ${label}`}
        isSelected={task.checked}
        isDisabled={!editor?.isEditable}
        onChange={() => editor && toggleTask(editor, task.pos)}
      >
        <Checkbox />
      </CheckboxField>
      <SidebarItem
        onPress={() => editor && scrollToBlock(editor, task.pos)}
        className={`ps-2 ${task.checked ? "text-muted-foreground line-through" : ""}`}
      >
        <SidebarLabel>{label}</SidebarLabel>
      </SidebarItem>
    </div>
  );
}

function Attachments(props: { nodes: StorageNode[] }) {
  const navigate = useNavigate();
  const { href } = useWorkspacePaths();
  const shown = useSearch({
    strict: false,
    select: (search) => (search as { file?: string }).file,
  });
  const files = props.nodes.filter((node) => !isOmniDoc(node.mimeType));
  const open = (node: StorageNode) =>
    node.kind === "folder"
      ? void navigate({ href: href(pagePath(driveOf(node), node.id)) })
      : void navigate({
          to: ".",
          search: ((prev: Record<string, unknown>) => ({ ...prev, file: node.id })) as never,
        });
  return (
    <SidebarSection label="Attachments">
      {files.length === 0 && <Empty>No attachments</Empty>}
      {files.map((node) => (
        <SidebarItem key={node.id} onPress={() => open(node)} isCurrent={node.id === shown}>
          <FileGlyph
            kind={node.kind === "folder" ? "folder" : fileType(node.name, node.mimeType).kind}
            className="size-icon"
          />
          <SidebarLabel>{node.name}</SidebarLabel>
        </SidebarItem>
      ))}
    </SidebarSection>
  );
}

function Empty(props: { children: ReactNode }) {
  return <p className="px-2 py-1.5 text-sm text-subtle-foreground">{props.children}</p>;
}
