import { BLOCKED_SRC_ATTR } from "@omni/mail-core/blocked-src";
import { useEffect, useRef, useState } from "react";
import { routeFrameContextMenu } from "@/components/ui/context-menu";
import { useDarkScheme } from "@/lib/color-scheme.ts";
import { routeFrameLinks } from "@/lib/desktop.ts";
import { MESSAGE_FRAME_SANDBOX } from "@/lib/message-html.ts";
import { applyMessageScheme, type MessageScheme } from "@/lib/message-scheme.ts";
import { messageHtmlUrl } from "@/lib/urls.ts";
import { READING } from "./reading.ts";

const MAX_REFITS = 200;
const RUNAWAY_STEPS = 3;

const FRAME_DEFAULTS =
  'html{padding:16px}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}';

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

function frameClass(
  scheme: MessageScheme | undefined,
  dark: boolean,
  flat: boolean | undefined,
  designed: boolean,
) {
  const ground = scheme === "light" || !scheme ? "bg-paper" : "";
  const hidden = scheme ? "" : "invisible";
  if (designed) return `mx-auto mb-4 block rounded-xl ${READING} ${ground} ${hidden}`;
  if (flat && !dark) return `-ms-4 block ${READING} ${ground} ${hidden}`;
  if (flat) return `block ${READING} rounded-xl ${ground} ${hidden}`;
  if (scheme === "themed") return `mr-5 mb-4 ml-17 block w-[calc(100%-5.5rem)] max-w-3xl ${hidden}`;
  if (dark) return `mx-4 mb-4 block w-[calc(100%-2rem)] max-w-3xl rounded-xl ${ground} ${hidden}`;
  return `block ${READING} ${ground} ${hidden}`;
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
 * A designed email (laid out in tables) is centred on the page; any other keeps to the text's side.
 */
export function FullMessage(props: {
  threadId: string;
  messageId: string;
  /** On the page (a single email), not inside a card: the frame is the message's own island. */
  flat?: boolean | undefined;
}) {
  const { threadId, messageId } = props;
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number>();
  const [scheme, setScheme] = useState<MessageScheme>();
  const [designed, setDesigned] = useState(false);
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
    let step = 0;
    let repeats = 0;
    const fit = () => {
      const doc = frame.contentDocument;
      if (!doc?.documentElement || !doc.body) return;
      const style = doc.defaultView?.getComputedStyle(doc.documentElement);
      const padY =
        (Number.parseFloat(style?.paddingTop ?? "0") || 0) +
        (Number.parseFloat(style?.paddingBottom ?? "0") || 0);
      const next = Math.ceil(
        Math.max(doc.documentElement.getBoundingClientRect().height, doc.body.scrollHeight + padY),
      );
      const grew = next - last;
      repeats = grew > 0 && grew === step ? repeats + 1 : 0;
      step = grew;
      last = next;
      if (++refits > MAX_REFITS || repeats >= RUNAWAY_STEPS) return observer?.disconnect();
      setHeight(next);
    };
    const onLoad = () => {
      loadRemoteImages(frame);
      applyFrameDefaults(frame);
      loaded.current = true;
      setDesigned(!!frame.contentDocument?.querySelector("table"));
      setScheme(applyMessageScheme(frame, darkRef.current));
      unroute();
      unroute = routeFrameContextMenu(frame);
      unrouteLinks();
      unrouteLinks = routeFrameLinks(frame);
      refits = 0;
      last = 0;
      step = 0;
      repeats = 0;
      fit();
      observer?.disconnect();
      const body = frame.contentDocument?.body;
      if (body) {
        observer = new ResizeObserver(fit);
        observer.observe(body);
      }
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
      className={frameClass(scheme, dark, props.flat, designed)}
    />
  );
}
