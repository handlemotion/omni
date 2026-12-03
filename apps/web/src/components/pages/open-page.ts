import type { Editor } from "@tiptap/core";
import { useEffect, useState, useSyncExternalStore } from "react";

let open: { nodeId: string; editor: Editor } | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Shows `editor` as page `nodeId`'s, so the shell around the card (the sidebar's contents and
 * tasks, the Insert panel) reads and changes the same document. Answers how to take it back.
 */
export function showOpenEditor(nodeId: string, editor: Editor) {
  open = { nodeId, editor };
  for (const listener of listeners) listener();
  return () => {
    if (open?.editor !== editor) return;
    open = null;
    for (const listener of listeners) listener();
  };
}

/** The editor of page `nodeId` while it is on screen; null before it is up or for another page. */
export function useOpenEditor(nodeId: string | undefined) {
  const now = useSyncExternalStore(subscribe, () => open);
  return now && now.nodeId === nodeId ? now.editor : null;
}

/** A heading or a to-do in the page, by where it starts in the document. */
export interface DocHeading {
  pos: number;
  text: string;
  level: 1 | 2 | 3;
}

export interface DocTask {
  pos: number;
  text: string;
  checked: boolean;
}

function marksOf(editor: Editor) {
  const headings: DocHeading[] = [];
  const tasks: DocTask[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const level = Number(node.attrs.level);
      const text = node.textContent.trim();
      if (text && level >= 1 && level <= 3)
        headings.push({ pos, text, level: level as DocHeading["level"] });
      return false;
    }
    if (node.type.name === "taskItem") {
      tasks.push({
        pos,
        text: node.firstChild?.textContent.trim() ?? "",
        checked: node.attrs.checked === true,
      });
    }
    return true;
  });
  return { headings, tasks };
}

const NONE = { headings: [] as DocHeading[], tasks: [] as DocTask[] };

/** The page's headings and to-dos, read again as the document changes (here or elsewhere). */
export function useDocMarks(editor: Editor | null) {
  const [marks, setMarks] = useState(NONE);
  useEffect(() => {
    if (!editor) return setMarks(NONE);
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setMarks(marksOf(editor)));
    };
    read();
    editor.on("update", read);
    return () => {
      cancelAnimationFrame(frame);
      editor.off("update", read);
    };
  }, [editor]);
  return marks;
}

const smooth = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Scrolls the page so the block starting at `pos` sits at the top. */
export function scrollToBlock(editor: Editor, pos: number) {
  const dom = editor.view.nodeDOM(pos);
  if (dom instanceof HTMLElement)
    dom.scrollIntoView({ block: "start", behavior: smooth() ? "smooth" : "auto" });
}

/** Ticks or unticks the to-do at `pos`. */
export function toggleTask(editor: Editor, pos: number) {
  editor
    .chain()
    .command(({ tr }) => {
      const node = tr.doc.nodeAt(pos);
      if (node?.type.name !== "taskItem") return false;
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: node.attrs.checked !== true });
      return true;
    })
    .run();
}

/** The heading being read: the last one above the top of the page's scroller, or the first. */
export function useReadingHeading(editor: Editor | null, headings: DocHeading[]) {
  const [reading, setReading] = useState<number | null>(null);
  useEffect(() => {
    const first = headings[0];
    const scroller = editor?.view.dom.closest(".overflow-auto");
    if (!editor || !first || !scroller) return setReading(null);
    const update = () => {
      const top = scroller.getBoundingClientRect().top + 80;
      let at = first.pos;
      for (const heading of headings) {
        const dom = editor.view.nodeDOM(heading.pos);
        if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= top) at = heading.pos;
      }
      setReading(at);
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    return () => scroller.removeEventListener("scroll", update);
  }, [editor, headings]);
  return reading;
}
