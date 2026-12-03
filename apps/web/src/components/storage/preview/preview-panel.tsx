import { fileType, formatBytes } from "@omni/client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  IconCheck,
  IconMaximize,
  IconMinimize,
  IconPencil,
  IconX,
} from "@/components/icons/central";
import type { SettingsRowMenuItem } from "@/components/settings/kit/settings-row-menu";
import { PageNav } from "@/components/shell/page-nav";
import { Button, PageBarActions } from "@/components/ui/button";
import { useInShellPanel } from "@/components/shell/shell-panel";
import { PresenceStack } from "@/components/talk/presence-stack";
import {
  DescriptionDetails,
  DescriptionList,
  DescriptionTerm,
} from "@/components/ui/description-list";
import { Heading } from "@/components/ui/heading";
import { MiddleTruncate } from "@/components/ui/middle-truncate";
import type { InlineRename } from "@/hooks/use-inline-rename.ts";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DocCommentsContext,
  useDocCommentsState,
  type DocComments,
} from "@/hooks/use-doc-comments.ts";
import { useFileEditors } from "@/hooks/use-file-presence.ts";
import { useShowDetails } from "@/hooks/use-show-details.ts";
import { useMembers } from "@/hooks/use-organization.ts";
import { useMember } from "@/hooks/use-session.ts";
import { type StorageNode } from "@/lib/storage.ts";
import { TalkFace } from "@/components/talk/presence-stack";
import { TypeBadge } from "../file-glyph.tsx";
import { FIELD_OFFSET, NameField } from "../name-field.tsx";
import { PdfMarksContext } from "./pdf-marks.tsx";
import {
  canEditFile,
  DocumentEditor,
  isDoc,
  preloadRichEditor,
  useEditSession,
  type EditSession,
} from "../editor/document-editor.tsx";
import { DocBar, DocBarActions } from "../editor/doc-bar.tsx";
import { DocLoading } from "../editor/doc-loading.tsx";
import { FloatingOutline } from "../editor/doc-outline.tsx";
import { HeaderMenu } from "./header-menu.tsx";
import { PreviewBody } from "./preview-body.tsx";
import { PreviewRail } from "./preview-rail.tsx";
import { usePreviewTools } from "./preview-tools.tsx";
import { downloadFile } from "@/lib/download.ts";
import { DAY_YEAR } from "@/lib/dates.ts";

export function PreviewPanel(props: {
  node: StorageNode;
  url: string;
  /** Absent on a shared link's own page, where the file is the whole page: no Close. */
  onClose?: (() => void) | undefined;
  onDownload?: (() => void) | undefined;
  menu: SettingsRowMenuItem[];
  fullScreen: boolean;
  onFullScreen?: (() => void) | undefined;
  /** False outside the app shell (a shared link's page): no sidebar toggle. */
  shell: boolean;
  /** The person may change the file: Edit, for a text file. */
  canWrite: boolean;
  /** Opened through a shared link: its door for versions, comments and editing. */
  shareId?: string | undefined;
  /** Rename from its menu turns the title into a field. */
  rename?: InlineRename | undefined;
  /** False for a shared link's viewer: a doc reads as a page, with no comments. */
  canComment?: boolean;
  /** False on a shared link that forbids downloads: a doc has no Export. */
  canExport?: boolean;
  /** The folders above it, ending in its name: a doc's page header reads as where it lives. */
  trail?: ((leaf: string) => ReactNode) | undefined;
  /** Opened through a link whose doc this person joins live (`live` in its answer). */
  sharedLive?: boolean;
  pageActions?: ReactNode;
  afterBody?: ReactNode;
  /** False where the page's headings are listed elsewhere (Pages' sidebar): no Outline. */
  outline?: boolean;
}) {
  const { node } = props;
  const tools = usePreviewTools(node, props.shareId, {
    versions: !props.shareId || props.canWrite,
    comments: props.canComment !== false,
  });
  const shown = tools.shown;
  const download = shown && props.onDownload ? () => downloadFile(shown.url) : props.onDownload;
  const session = useEditSession(
    node,
    props.url,
    props.shareId,
    props.canWrite,
    props.sharedLive === true,
  );
  const canEdit = props.canWrite && canEditFile(node) && !shown;
  const doc = canEditFile(node) && !shown && isDoc(node);
  const edgeless = useEdgeless(props.fullScreen);
  const inset = headerInset(edgeless);
  const editingBody = useAlwaysEditing(session, doc);
  const comments = useDocCommentsState(
    node.id,
    props.shareId,
    doc && session.editing && props.canComment !== false,
  );
  const [details, toggleDetails] = useShowDetails();
  const exports = doc && !shown ? session.text : undefined;
  const page = !!exports && props.fullScreen;
  const [floating, setFloating] = useState(false);
  return (
    <section aria-label={node.name} className="flex min-w-0 flex-1 flex-col bg-background">
      <PanelHeader
        {...props}
        page={page}
        floating={floating}
        inset={inset}
        session={session}
        exports={exports}
        canEdit={canEdit}
        doc={doc}
        items={versionAware(props.menu, download)}
        details={details}
        onDetails={toggleDetails}
      />
      {!page && (
        <DocBar
          node={node}
          items={props.menu}
          session={session}
          text={exports}
          border={!edgeless}
          canExport={props.canExport}
        />
      )}
      <div
        className={`flex min-h-0 flex-1 flex-col ${page ? "bg-background" : "bg-surface"} ${edgeless ? "" : "border-s"}`}
      >
        {editingBody ? (
          <EditingBody
            session={session}
            comments={comments.on ? comments : null}
            shareId={props.shareId}
            onDownload={props.onDownload}
            page={page}
            onFloating={setFloating}
            afterBody={props.afterBody}
          />
        ) : (
          <>
            <Stage node={node} url={props.url} tools={tools} onDownload={download} />
            <PreviewAttachments>{props.afterBody}</PreviewAttachments>
          </>
        )}
      </div>
      <Details node={shown?.node ?? node} border={!edgeless} shown={details} />
    </section>
  );
}

function PreviewAttachments({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <div className="max-h-1/2 shrink-0 overflow-y-auto px-5">{children}</div>;
}

function PanelHeader(props: {
  node: StorageNode;
  page: boolean;
  floating: boolean;
  inset: string;
  fullScreen: boolean;
  shell: boolean;
  rename?: InlineRename | undefined;
  trail?: ((leaf: string) => ReactNode) | undefined;
  menu: SettingsRowMenuItem[];
  items: SettingsRowMenuItem[];
  session: EditSession;
  exports: (() => string | undefined) | undefined;
  canExport?: boolean | undefined;
  canEdit: boolean;
  doc: boolean;
  details: boolean;
  onDetails: () => void;
  pageActions?: ReactNode;
  outline?: boolean | undefined;
  onFullScreen?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
}) {
  const { node, page, session, exports } = props;
  return (
    <div
      className={`flex h-bar shrink-0 items-center gap-3 ps-4 pe-2 ${page ? "" : "border-b"} ${props.inset}`}
    >
      {props.fullScreen && props.shell && <PageNav />}
      <Title node={node} rename={props.rename} trail={page ? props.trail : undefined} />
      <div className="flex shrink-0 items-center gap-1.5">
        {props.shell && <FileEditors nodeId={node.id} />}
        {props.fullScreen && props.shell && <PresenceStack />}
        <PageBarActions bare={page && session.editing}>
          {page && exports && (
            <DocBarActions
              node={node}
              items={props.menu}
              session={session}
              text={exports}
              canExport={props.canExport}
              outline={props.outline !== false && !props.floating}
            />
          )}
          {props.pageActions}
          <EditActions session={session} canEdit={props.canEdit} doc={props.doc} />
          <HeaderMenu
            dirty={session.dirty}
            node={node}
            items={props.items}
            exports={exports}
            details={props.details}
            onDetails={props.onDetails}
          />
          <WindowActions
            fullScreen={props.fullScreen}
            onFullScreen={props.onFullScreen}
            onClose={page && props.trail ? undefined : props.onClose}
          />
        </PageBarActions>
      </div>
    </div>
  );
}

function EditingBody(props: {
  session: EditSession;
  comments: DocComments | null;
  shareId: string | undefined;
  onDownload?: (() => void) | undefined;
  page: boolean;
  onFloating: (floating: boolean) => void;
  afterBody?: ReactNode;
}) {
  const { session, comments, onFloating } = props;
  const area = useRef<HTMLDivElement>(null);
  const floating = props.page && !props.afterBody;
  useEffect(() => {
    onFloating(floating);
    return () => onFloating(false);
  }, [floating, onFloating]);
  return (
    <DocCommentsContext value={comments}>
      <div className="flex min-h-0 flex-1">
        <div ref={area} className="relative flex min-w-0 flex-1 flex-col">
          {session.editing && (
            <DocumentEditor
              session={session}
              afterBody={props.afterBody}
              onDownload={props.onDownload}
            />
          )}
          {floating && <FloatingOutline root={area} />}
          {isDoc(session.editor.node) && !session.shown && <DocLoading />}
        </div>
      </div>
    </DocCommentsContext>
  );
}

function Details(props: { node: StorageNode; border: boolean; shown: boolean }) {
  const { node } = props;
  if (!props.shown) return null;
  const rows: [string, ReactNode][] = [
    ["Kind", <TypeBadge key="kind" label={fileType(node.name, node.mimeType).label} />],
    ["Size", formatBytes(node.size)],
    ["Modified", DAY_YEAR.format(new Date(node.updatedAt))],
    ["Created", DAY_YEAR.format(new Date(node.createdAt))],
  ];
  return (
    <DescriptionList
      className={`flex h-10 shrink-0 items-center justify-between gap-x-5 overflow-hidden border-t px-5 text-sm sm:text-sm ${props.border ? "border-s" : ""}`}
    >
      {rows.map(([term, value]) => (
        <div key={term} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <DescriptionTerm className="border-none p-0 sm:p-0">{term}</DescriptionTerm>
          <DescriptionDetails className="border-none p-0 tabular-nums sm:border-none sm:p-0">
            {value}
          </DescriptionDetails>
        </div>
      ))}
    </DescriptionList>
  );
}

function FileEditors(props: { nodeId: string }) {
  const me = useMember().member.id;
  const editors = useFileEditors(props.nodeId).filter((editor) => editor.memberId !== me);
  const members = useMembers().data?.members ?? [];
  if (editors.length === 0) return null;
  return (
    <div className="me-1 flex items-center">
      {editors.map((editor) => {
        const member = members.find((m) => m.id === editor.memberId);
        const name = member?.user.name || member?.user.email || "Someone";
        return (
          <TooltipTrigger key={editor.memberId} delay={400}>
            <Button
              intent="plain"
              size="sq-sm"
              isCircle
              aria-label={`${name} is editing`}
              className="relative -ms-2 first:ms-0 hover:z-10"
            >
              <TalkFace
                person={{ name, image: member?.user.image ?? null }}
                size={24}
                className="ring-2 ring-background"
              />
            </Button>
            <Tooltip>{name} is editing</Tooltip>
          </TooltipTrigger>
        );
      })}
    </div>
  );
}

function EditActions(props: { session: EditSession; canEdit: boolean; doc: boolean }) {
  const { session } = props;
  if (!session.editing) {
    return (
      props.canEdit && (
        <Action label="Edit" onPress={session.start}>
          <IconPencil />
        </Action>
      )
    );
  }
  if (props.doc) return null;
  return (
    <>
      <Button
        intent="outline"
        size="sm"
        isDisabled={!session.dirty}
        isPending={session.saving}
        onPress={() => void session.save()}
      >
        Save
      </Button>
      {!props.doc && (
        <Action label="Done" isDisabled={session.saving} onPress={() => void session.done()}>
          <IconCheck />
        </Action>
      )}
    </>
  );
}

function useAlwaysEditing(session: EditSession, doc: boolean) {
  const { editing, start, editor } = session;
  useEffect(() => {
    if (doc) preloadRichEditor();
  }, [doc]);
  useEffect(() => {
    if (doc && !editing) start();
  }, [doc, editing, start, editor.node.id]);
  return editing || doc;
}

function WindowActions(props: {
  fullScreen: boolean;
  onFullScreen: (() => void) | undefined;
  onClose: (() => void) | undefined;
}) {
  return (
    <>
      {props.onFullScreen && (
        <Action
          label={props.fullScreen ? "Side by side" : "Full screen"}
          onPress={props.onFullScreen}
        >
          {props.fullScreen ? <IconMinimize /> : <IconMaximize />}
        </Action>
      )}
      {props.onClose && (
        <Action label="Close" onPress={props.onClose}>
          <IconX />
        </Action>
      )}
    </>
  );
}

function versionAware(items: SettingsRowMenuItem[], download: (() => void) | undefined) {
  if (!download) return items;
  return items.map((item) => (item.label === "Download" ? { ...item, onAction: download } : item));
}

function Action(props: {
  label: string;
  onPress: () => void;
  isDisabled?: boolean;
  children: ReactNode;
}) {
  return (
    <TooltipTrigger delay={400}>
      <Button
        intent="ghost"
        size="sq-sm"
        aria-label={props.label}
        isDisabled={props.isDisabled}
        onPress={props.onPress}
      >
        {props.children}
      </Button>
      <Tooltip>{props.label}</Tooltip>
    </TooltipTrigger>
  );
}

function Stage(props: {
  node: StorageNode;
  url: string;
  tools: ReturnType<typeof usePreviewTools>;
  onDownload?: (() => void) | undefined;
}) {
  const { shown, marks, rail, contentVersion } = props.tools;
  return (
    <>
      <PdfMarksContext value={marks}>
        <PreviewBody
          key={
            shown?.key ??
            `current:${props.node.id}:${props.node.contentVersion ?? contentVersion ?? ""}`
          }
          node={shown?.node ?? props.node}
          url={shown?.url ?? props.url}
          onDownload={props.onDownload}
        />
      </PdfMarksContext>
      <PreviewRail {...rail} />
    </>
  );
}

function Title(props: {
  node: StorageNode;
  rename?: InlineRename | undefined;
  trail?: ((leaf: string) => ReactNode) | undefined;
}) {
  const { node, rename } = props;
  const renaming = rename?.renaming?.id === node.id && rename.renaming.at === "preview";
  if (renaming && rename.renaming?.step === "naming") {
    return (
      <NameField
        name={node.name}
        label="Name"
        select="stem"
        className={FIELD_OFFSET.row}
        onFinish={(value, by) => rename.finish(node, value, by)}
      />
    );
  }
  const name = renaming && rename.renaming ? rename.renaming.name : node.name;
  if (props.trail)
    return <div className="flex min-w-0 flex-1 items-center">{props.trail(name)}</div>;
  return (
    <Heading level={2} className="min-w-0 flex-1 text-md" title={name}>
      <MiddleTruncate text={name} />
    </Heading>
  );
}

const useEdgeless = (fullScreen: boolean) => useInShellPanel() || fullScreen;

const headerInset = (fullScreen: boolean) => (fullScreen ? "" : "border-s");
