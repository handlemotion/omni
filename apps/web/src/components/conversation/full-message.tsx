import { BLOCKED_SRC_ATTR } from "@omni/mail-core/blocked-src";
import { useEffect, useRef, useState } from "react";
import { routeFrameContextMenu } from "@/components/ui/context-menu";
import { useDarkScheme } from "@/lib/color-scheme.ts";
import { routeFrameLinks } from "@/lib/desktop.ts";
import { MESSAGE_FRAME_SANDBOX } from "@/lib/message-html.ts";
import { applyMessageScheme, type MessageScheme } from "@/lib/message-scheme.ts";
import { messageHtmlUrl } from "@/lib/urls.ts";

const MAX_REFITS = 200;
const RUNAWAY_STEPS = 3;
const MIN_SIDE_PADDING = 12;

const FRAME_DEFAULTS =
  'html{padding:8px 20px 20px}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}';

const FRAME_FIT =
  "html,body{height:auto!important;min-height:0!important;overflow-y:hidden!important}body{display:flow-root}";

function applyFrameDefaults(frame: HTMLIFrameElement) {
  const doc = frame.contentDocument;
  if (!doc?.head) return;
  const style = doc.createElement("style");
  style.textContent = FRAME_DEFAULTS;
  doc.head.prepend(style);
  const fit = doc.createElement("style");
  fit.textContent = FRAME_FIT;
  doc.head.append(fit);
}

function frameClass(scheme: MessageScheme | undefined) {
  if (!scheme) return "invisible block w-full";
  if (scheme === "themed") return "mx-5 mt-2 mb-5 block w-[calc(100%-2.5rem)]";
  return `block w-full ${scheme === "light" ? "bg-paper" : ""}`;
}

function hasOwnSidePadding(doc: Document) {
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let sawText = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    const parent = node.parentElement;
    if (!parent || parent.getClientRects().length === 0) continue;
    sawText = true;
    let left = 0;
    let right = 0;
    for (let el: Element | null = parent; el && el !== doc.documentElement; el = el.parentElement) {
      const cs = doc.defaultView?.getComputedStyle(el);
      left += Number.parseFloat(cs?.paddingLeft ?? "0") || 0;
      right += Number.parseFloat(cs?.paddingRight ?? "0") || 0;
    }
    if (left < MIN_SIDE_PADDING || right < MIN_SIDE_PADDING) return false;
  }
  return sawText;
}

const isTransparentColor = (color: string) =>
  color === "transparent" || color === "rgba(0, 0, 0, 0)";

function hasVisibleSideBorder(cs: CSSStyleDeclaration) {
  const left =
    Number.parseFloat(cs.borderLeftWidth) > 0 &&
    cs.borderLeftStyle !== "none" &&
    !isTransparentColor(cs.borderLeftColor);
  const right =
    Number.parseFloat(cs.borderRightWidth) > 0 &&
    cs.borderRightStyle !== "none" &&
    !isTransparentColor(cs.borderRightColor);
  return left || right;
}

function hasFlushSideBorder(doc: Document, available: number) {
  const view = doc.defaultView;
  if (!view || available <= 0) return false;
  for (const el of doc.body.querySelectorAll("*")) {
    const cs = view.getComputedStyle(el);
    if (!hasVisibleSideBorder(cs)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.left < MIN_SIDE_PADDING || available - rect.right < MIN_SIDE_PADDING) return true;
  }
  return false;
}

function measureFlushBorder(doc: Document, available: number) {
  doc.documentElement.style.zoom = "";
  doc.documentElement.style.padding = "0";
  return hasFlushSideBorder(doc, available);
}

function framePadY(doc: Document) {
  const style = doc.defaultView?.getComputedStyle(doc.documentElement);
  return (
    (Number.parseFloat(style?.paddingTop ?? "0") || 0) +
    (Number.parseFloat(style?.paddingBottom ?? "0") || 0)
  );
}

function fitFrameWidth(frame: HTMLIFrameElement, doc: Document) {
  const available = frame.clientWidth;
  doc.documentElement.style.zoom = "";
  const natural = Math.max(doc.documentElement.scrollWidth, doc.body.scrollWidth);
  const zoom = available > 0 && natural > available + 1 ? available / natural : 1;
  if (zoom < 1) doc.documentElement.style.zoom = String(zoom);
  return zoom;
}

function loadRemoteImages(frame: HTMLIFrameElement | null) {
  for (const img of frame?.contentDocument?.querySelectorAll(`img[${BLOCKED_SRC_ATTR}]`) ?? []) {
    img.setAttribute("src", img.getAttribute(BLOCKED_SRC_ATTR) ?? "");
    img.removeAttribute(BLOCKED_SRC_ATTR);
  }
}

/**
 * A message's sanitized HTML, as the sender laid it out. Sandboxed with scripts off; same-origin
 * so its images can send the session cookie (see `messageHtmlUrl`), which also lets this page
 * read the document's height and swap in its remote images, through the image proxy, as it opens.
 * The frame grows to fit its content, so the conversation scrolls as one page instead
 * of a box inside a box. In the dark theme it takes the theme only when that keeps every line
 * readable (`applyMessageScheme`); otherwise it is a light sheet, as the sender drew it.
 * It fills its message's island edge to edge; themed text starts level with the sender's name.
 */
export function FullMessage({ threadId, messageId }: { threadId: string; messageId: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number>();
  const [scheme, setScheme] = useState<MessageScheme>();
  const dark = useDarkScheme();
  const darkRef = useRef(dark);
  const loaded = useRef(false);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;
    let unroute = () => {};
    let unrouteLinks = () => {};
    let refits = 0;
    let last = 0;
    let lastZoom = 1;
    let lastWidth = -1;
    let ownSidePadding = false;
    let flushBorder = false;
    let step = 0;
    let repeats = 0;
    const fit = () => {
      const doc = frame.contentDocument;
      if (!doc?.documentElement || !doc.body) return;
      const available = frame.clientWidth;
      if (ownSidePadding && available !== lastWidth) {
        lastWidth = available;
        flushBorder = measureFlushBorder(doc, available);
      }
      doc.documentElement.style.padding = ownSidePadding && !flushBorder ? "0" : "";
      const zoom = fitFrameWidth(frame, doc);
      const rawHeight = Math.max(
        doc.documentElement.getBoundingClientRect().height,
        (doc.body.scrollHeight + framePadY(doc)) * zoom,
      );
      const next = Math.ceil(rawHeight);
      const grew = next - last;
      const zoomChanged = Math.abs(zoom - lastZoom) > 0.002;
      lastZoom = zoom;
      repeats = !zoomChanged && grew > 0 && grew === step ? repeats + 1 : 0;
      step = grew;
      last = next;
      if (++refits > MAX_REFITS || repeats >= RUNAWAY_STEPS) return observer?.disconnect();
      setHeight(next);
    };
    const onLoad = () => {
      loadRemoteImages(frame);
      applyFrameDefaults(frame);
      const doc = frame.contentDocument;
      ownSidePadding = !!doc?.documentElement && !!doc.body && hasOwnSidePadding(doc);
      lastWidth = -1;
      flushBorder = false;
      loaded.current = true;
      setScheme(applyMessageScheme(frame, darkRef.current));
      unroute();
      unroute = routeFrameContextMenu(frame);
      unrouteLinks();
      unrouteLinks = routeFrameLinks(frame);
      refits = 0;
      last = 0;
      lastZoom = 1;
      step = 0;
      repeats = 0;
      fit();
      observer?.disconnect();
      observer = new ResizeObserver(fit);
      observer.observe(frame);
      const body = frame.contentDocument?.body;
      if (body) observer.observe(body);
    };
    frame.addEventListener("load", onLoad);
    return () => {
      frame.removeEventListener("load", onLoad);
      observer?.disconnect();
      unroute();
      unrouteLinks();
    };
  }, []);

  useEffect(() => {
    darkRef.current = dark;
    if (loaded.current && ref.current) setScheme(applyMessageScheme(ref.current, dark));
  }, [dark]);

  return (
    <iframe
      ref={ref}
      title="Full message"
      src={messageHtmlUrl(threadId, messageId)}
      sandbox={MESSAGE_FRAME_SANDBOX}
      data-scheme={scheme}
      style={{
        height: height ?? 160,
        colorScheme: scheme === "light" || !scheme ? "light" : "dark",
      }}
      className={frameClass(scheme)}
    />
  );
}
