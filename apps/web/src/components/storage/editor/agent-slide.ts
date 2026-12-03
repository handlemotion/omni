import { isChangeOrigin } from "@tiptap/extension-collaboration";
import type { Editor } from "@tiptap/react";
import { useEffect } from "react";

const SLIDE_ID = "agent-slide";
const SLIDE_MS = 260;
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const MOVED = 0.5;

function slides(block: Element) {
  return block.getAnimations().filter((animation) => animation.id === SLIDE_ID);
}

function tops(editor: Editor, scroller: HTMLElement) {
  const box = scroller.getBoundingClientRect();
  const near = { from: box.top - box.height, to: box.bottom + box.height };
  const seen = new Map<Element, number>();
  for (const block of editor.view.dom.children) {
    const { top, bottom } = block.getBoundingClientRect();
    if (bottom >= near.from && top <= near.to) seen.set(block, top);
  }
  return { box, seen };
}

/**
 * A change that comes from elsewhere (an agent's edit, a teammate's) re-flows the page; the blocks
 * on screen glide from where they were to where the change leaves them, instead of jumping. Only
 * the blocks around the view are measured and moved: a rewrite above or below it moves nothing
 * on screen, so it costs no animation and no jump. The glide is a `transform` (the compositor's,
 * not layout), and a change that lands mid-glide starts from where the block is drawn.
 */
export function useAgentSlide(editor: Editor, scroller: HTMLElement | null) {
  useEffect(() => {
    if (!scroller) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let before: ReturnType<typeof tops> | null = null;
    const willChange = ({ transaction }: { transaction: Parameters<typeof isChangeOrigin>[0] }) => {
      before =
        transaction.docChanged && isChangeOrigin(transaction) && !calm.matches
          ? tops(editor, scroller)
          : null;
    };
    const changed = () => {
      const was = before;
      before = null;
      if (!was) return;
      for (const block of was.seen.keys()) for (const slide of slides(block)) slide.cancel();
      const now = tops(editor, scroller);
      for (const [block, from] of was.seen) {
        const to = now.seen.get(block);
        if (to === undefined || Math.abs(from - to) < MOVED) continue;
        const onscreen = (top: number) =>
          top <= now.box.bottom && top + block.getBoundingClientRect().height >= now.box.top;
        if (!onscreen(from) && !onscreen(to)) continue;
        block.animate([{ transform: `translateY(${from - to}px)` }, { transform: "none" }], {
          id: SLIDE_ID,
          duration: SLIDE_MS,
          easing: EASE_OUT,
        });
      }
    };
    editor.on("beforeTransaction", willChange);
    editor.on("transaction", changed);
    return () => {
      editor.off("beforeTransaction", willChange);
      editor.off("transaction", changed);
    };
  }, [editor, scroller]);
}
