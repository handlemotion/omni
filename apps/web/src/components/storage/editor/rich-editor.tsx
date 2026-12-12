import { isOmniDoc } from "@omni/docs/file";
import { useQuery } from "@tanstack/react-query";
import { Collaboration, isChangeOrigin } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { Editor, EditorContent, useEditor } from "@tiptap/react";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { IconChevronRight } from "@/components/icons/central";
import { useDocComments, useLiveComments } from "@/hooks/use-doc-comments.ts";
import { useDocFiles } from "@/hooks/use-doc-files.ts";
import { useFilePlace } from "@/hooks/use-storage.ts";
import type { EditorView } from "@tiptap/pm/view";
import type * as Y from "yjs";
import { useAgentEditing } from "@/hooks/use-agent-editing.ts";
import { openLiveDoc, type LiveDoc } from "@/lib/live-doc.ts";
import { sessionQuery } from "@/lib/session.ts";
import type { StorageNode } from "@/lib/storage.ts";
import type { EditorProps } from "./document-editor.tsx";
import { BlockComment } from "./block-comment.tsx";
import { BlockHandle, FormatBar } from "./block-tools.tsx";
import { AgentFace, AgentStatus } from "./agent-presence.tsx";
import { AgentInk, useAgentInk } from "./agent-ink.ts";
import { CollaboratorFaces, faceAnchor } from "./collaborator-faces.tsx";
import { commentOnSelection, useCommentMarks, useCommentsExtension } from "./comment-marks.ts";
import { useOptionalStorageLinks } from "@/hooks/use-storage-links.ts";
import { storageErrorToast } from "../storage-errors.ts";
import { docExtensions, Dropdown, pageLoss, readableMarkdown } from "@omni/docs";
import { showOpenEditor } from "./open-editor.ts";
import { BLOCK_DRAG_TYPE, BLOCKS, dropPosition, insertBlock } from "./blocks.ts";
import { DriveFiles } from "./drive-files.tsx";
import { DocThreads } from "./doc-threads.tsx";
import { SlashMenu } from "./slash-menu.tsx";
import SourceEditor from "./source-editor.tsx";
import "./rich-editor.css";

const CHEVRON = renderToStaticMarkup(<IconChevronRight />);

const PageDropdown = Dropdown.configure({
  persist: true,
  renderToggleButton: ({ element, isOpen }) => {
    element.innerHTML = CHEVRON;
    element.className = "document-dropdown-toggle";
    element.setAttribute("aria-label", isOpen ? "Close dropdown" : "Open dropdown");
    element.setAttribute("aria-expanded", String(isOpen));
  },
});

const blocks = (live: boolean) => [
  ...docExtensions({ history: !live }).map((each) =>
    each.name === Dropdown.name ? PageDropdown : each,
  ),
  SlashMenu,
];

const EXTENSIONS = blocks(false);

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function useOpensWithHeading(editor: Editor, name: string) {
  const [titled, setTitled] = useState(false);
  useEffect(() => {
    const check = () => {
      const first = editor.state.doc.firstChild;
      setTitled(
        first?.type.name === "heading" &&
          first.attrs.level === 1 &&
          sameTitle(first.textContent, name),
      );
    };
    check();
    editor.on("transaction", check);
    return () => {
      editor.off("transaction", check);
    };
  }, [editor, name]);
  return titled;
}

const liveExtensions = (doc: Y.Doc) => [
  ...blocks(true),
  Collaboration.configure({ document: doc }),
  AgentInk,
];

/** Who this tab is to the others in the doc: a name, a picture, and a colour that stays theirs. */
export interface Collaborator {
  name: string;
  color: string;
  image: string | null;
}

const COLLABORATOR_COLORS = 6;

/** The same person gets the same colour on every screen: picked from their member id, as hex. */
export function collaboratorColor(memberId: string) {
  let hash = 0;
  for (const char of memberId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const token = `--collaborator-${(hash % COLLABORATOR_COLORS) + 1}`;
  return getComputedStyle(document.documentElement).getPropertyValue(token).trim();
}

const withCarets = (live: LiveDoc, me: Collaborator) => [
  ...liveExtensions(live.doc),
  CollaborationCaret.configure({
    provider: { awareness: live.awareness },
    user: me,
    render: faceAnchor,
    selectionRender: () => ({}),
  }),
];

const useCollaborator = () => {
  const session = useQuery(sessionQuery()).data;
  return useMemo(() => {
    const name = session?.user.name || session?.user.email.split("@")[0] || "Someone";
    const me: Collaborator = {
      name,
      color: collaboratorColor(session?.member?.id ?? name),
      image: session?.user.image ?? null,
    };
    return me;
  }, [session?.user.name, session?.user.email, session?.user.image, session?.member?.id]);
};

function seedFrom(markdown: string) {
  return (doc: Y.Doc) => {
    const editor = new Editor({ extensions: liveExtensions(doc) });
    editor.commands.setContent(markdown, { contentType: "markdown" });
    editor.destroy();
  };
}

type Phase = { kind: "opening" } | { kind: "live"; doc: LiveDoc } | { kind: "off" };

export default function RichEditor(props: EditorProps) {
  const text = useMemo(() => readableMarkdown(props.text), [props.text]);
  const page = useMemo(() => pageLoss(text) === undefined, [text]);
  return page ? <LivePage {...props} text={text} /> : <SourceEditor {...props} live={undefined} />;
}

function LivePage(props: EditorProps) {
  const { live, nodeId } = props;
  const [phase, setPhase] = useState<Phase>(live ? { kind: "opening" } : { kind: "off" });
  useEffect(() => {
    if (!live) return;
    let opened: LiveDoc | null = null;
    let gone = false;
    void openLiveDoc({
      orgId: live.orgId,
      shared: live.shared,
      nodeId,
      contentVersion: live.contentVersion,
      seed: seedFrom(props.text),
      onReplaced: live.onReplaced,
      onFolded: live.onFolded,
      onAcked: live.onAcked,
      onOrphaned: live.onOrphaned,
    })
      .catch(() => null)
      .then((doc) => {
        if (gone) return doc?.close();
        opened = doc;
        live.onLive(doc);
        setPhase(doc ? { kind: "live", doc } : { kind: "off" });
      });
    return () => {
      gone = true;
      opened?.close();
      live.onLive(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (phase.kind === "opening") return props.loading;
  return <Page {...props} doc={phase.kind === "live" ? phase.doc : null} />;
}

function useDriveOptions(props: EditorProps) {
  const drive = useDocFiles(props.file, props.shareId);
  const links = useOptionalStorageLinks();
  const filePlace = useFilePlace();
  const router = useRouter();
  const hrefOf = (node: Pick<StorageNode, "id" | "space" | "teamspaceId" | "parentId">) =>
    links ? links.inFolder(node, "file", node.id) : "#";
  const latest = useRef({ drive, hrefOf, filePlace, router });
  useEffect(() => {
    latest.current = { drive, hrefOf, filePlace, router };
  });
  return useMemo(
    () => ({
      files: {
        upload: (file: File) => latest.current.drive.upload(file),
        image: (src: string) => latest.current.drive.image(src),
        find: (q: string) => latest.current.drive.find(q),
      },
      hrefOf: (node: StorageNode) => latest.current.hrefOf(node),
      open: (fileId: string) =>
        void latest.current.filePlace(fileId).then((place) => {
          if (!place) return;
          const href = latest.current.hrefOf({ id: fileId, ...place, parentId: place.folderId });
          void latest.current.router.navigate({ href });
        }),
      failed: (error: unknown, name: string) => storageErrorToast(error, `“${name}” was not added`),
    }),
    [],
  );
}

function Page(props: EditorProps & { doc: LiveDoc | null }) {
  const { onReady, onChange, name, doc } = props;
  const me = useCollaborator();
  const drive = useDriveOptions(props);
  const comments = useDocComments();
  const commenting = useCommentsExtension(comments);
  useLiveComments(doc, props.nodeId);
  const agent = useAgentEditing(doc);
  const editable = props.editable ?? true;
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const made = useRef<Editor | null>(null);
  const editorProps = useMemo(
    () => ({
      attributes: { class: "document-page", "aria-label": name, tabindex: editable ? "-1" : "0" },
      handleDrop: (view: EditorView, event: DragEvent) => {
        const id = event.dataTransfer?.getData(BLOCK_DRAG_TYPE);
        const block = id ? BLOCKS.find((each) => each.id === id) : undefined;
        if (!block || !made.current?.isEditable) return false;
        event.preventDefault();
        insertBlock(made.current, block, dropPosition(view, event));
        return true;
      },
    }),
    [name, editable],
  );
  const extensions = useMemo(
    () => [...(doc ? withCarets(doc, me) : EXTENSIONS), DriveFiles.configure(drive), ...commenting],
    [doc, me, drive, commenting],
  );
  const editor = useEditor({
    extensions,
    ...(doc ? {} : { content: props.text, contentType: "markdown" as const }),
    editorProps,
    onUpdate: ({ transaction }) => {
      if (!doc || !isChangeOrigin(transaction)) onChange();
    },
    onCreate: ({ editor: created }) => {
      if (!created.view.dom.contains(document.activeElement)) created.view.focus();
    },
  });
  useEffect(() => {
    made.current = editor;
  }, [editor]);
  useEffect(() => {
    onReady(() => editor.getMarkdown());
  }, [editor, onReady]);
  useEffect(() => showOpenEditor(props.nodeId, editor), [props.nodeId, editor]);
  useCommentMarks(editor, comments);
  useAgentInk(editor, doc);
  useEffect(() => {
    editor.setEditable(editable);
  }, [editor, editable]);
  const titled = useOpensWithHeading(editor, name);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={setScroller}
        className="relative flex min-h-0 flex-1 flex-col overflow-auto overscroll-contain"
      >
        {isOmniDoc(props.file.mimeType) && !titled && <h1 className="document-title">{name}</h1>}
        <EditorContent editor={editor} className={props.afterBody ? undefined : "flex-1"} />
        {props.afterBody && <div className="document-attachments">{props.afterBody}</div>}
        {doc && <CollaboratorFaces editor={editor} scroller={scroller} />}
        {doc && <AgentFace editor={editor} scroller={scroller} agent={agent} />}
        <BlockHandle editor={editor} />
        <BlockComment editor={editor} comments={comments} scroller={scroller} />
        <DocThreads editor={editor} comments={comments} scroller={scroller} />
        <FormatBar
          editor={editor}
          onComment={comments ? () => commentOnSelection(editor, comments) : undefined}
        />
      </div>
      <AgentStatus agent={agent} />
    </div>
  );
}
