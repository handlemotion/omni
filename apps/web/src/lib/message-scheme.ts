import {
  asksScheme,
  composite,
  contrastRatio,
  forceColorScheme,
  MIN_SCHEME_CONTRAST,
  parseColor,
  type Rgba,
} from "@omni/mail-core/scheme";

/**
 * How a message's HTML shows. `light`: as its sender drew it, on a light sheet. `dark`: on its
 * own dark-mode styles. `themed`: it sets no colours, so it takes the app's dark theme.
 */
export type MessageScheme = "light" | "dark" | "themed";

const STYLE_ID = "omni-scheme";
const PROBE = "rgb(1, 2, 3)";
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };
const originals = new WeakMap<MediaList, string>();
const styleOf = (el: Element) => (el.ownerDocument.defaultView ?? window).getComputedStyle(el);

function eachMedia(doc: Document, visit: (media: MediaList) => void) {
  const walk = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if ("media" in rule) visit((rule as CSSMediaRule).media);
      if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of doc.styleSheets) {
    visit(sheet.media);
    walk(sheet.cssRules);
  }
}

function forceMedia(doc: Document, scheme: "light" | "dark") {
  let dark = false;
  eachMedia(doc, (media) => {
    const original = originals.get(media) ?? media.mediaText;
    if (!asksScheme(original)) return;
    originals.set(media, original);
    dark ||= /prefers-color-scheme\s*:\s*dark/i.test(original);
    const next = forceColorScheme(original, scheme);
    if (media.mediaText !== next) media.mediaText = next;
  });
  return dark;
}

function textElements(doc: Document) {
  const found = new Set<Element>();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent && node.textContent?.trim() && parent.getClientRects().length > 0) found.add(parent);
  }
  return [...found];
}

const opaqueLayer = (style: CSSStyleDeclaration) => {
  const color = parseColor(style.backgroundColor);
  return style.backgroundImage !== "none" || (color !== null && color.a > 0);
};

function setsOwnColours(doc: Document) {
  const probe = doc.createElement("style");
  probe.textContent = `:where(html){color:${PROBE}}`;
  (doc.head ?? doc.documentElement).prepend(probe);
  try {
    const texts = textElements(doc);
    if (texts.some((el) => !el.closest("a, mark") && styleOf(el).color !== PROBE)) {
      return true;
    }
    const painted = new Set<Element>();
    for (const el of texts) {
      for (let node: Element | null = el; node && !painted.has(node); node = node.parentElement) {
        painted.add(node);
        if (node.localName !== "mark" && opaqueLayer(styleOf(node))) return true;
      }
    }
    return false;
  } finally {
    probe.remove();
  }
}

function groundOf(el: Element, canvas: Rgba) {
  const layers: Rgba[] = [];
  for (let node: Element | null = el; node; node = node.parentElement) {
    const style = styleOf(node);
    if (style.backgroundImage !== "none") return null;
    const color = parseColor(style.backgroundColor);
    if (!color || color.a === 0) continue;
    layers.push(color);
    if (color.a === 1) break;
  }
  return layers.reduceRight((under, layer) => composite(layer, under), canvas);
}

/** Whether any visible text sits on a ground too close to its own colour to read. */
export function hasIllegibleText(doc: Document, canvas: Rgba) {
  return textElements(doc).some((el) => {
    const style = styleOf(el);
    if (style.visibility !== "visible") return false;
    const ink = parseColor(style.color);
    const ground = groundOf(el, canvas);
    if (!ink || !ground) return false;
    return contrastRatio(composite(ink, ground), ground) < MIN_SCHEME_CONTRAST;
  });
}

function pageBehind(frame: HTMLIFrameElement) {
  const layers: Rgba[] = [];
  for (let node = frame.parentElement; node; node = node.parentElement) {
    const color = parseColor(getComputedStyle(node).backgroundColor);
    if (!color || color.a === 0) continue;
    layers.push(color);
    if (color.a === 1) break;
  }
  return layers.reduceRight((under, layer) => composite(layer, under), WHITE);
}

function edgeColour(doc: Document) {
  let el: Element | null = doc.body;
  for (let depth = 0; el && depth < 16; depth++) {
    const style = styleOf(el);
    const color = parseColor(style.backgroundColor);
    if (color && color.a === 1) return style.backgroundColor;
    if (style.backgroundImage !== "none" || (color && color.a > 0)) return null;
    const box = el.getBoundingClientRect();
    el =
      [...el.children].find((child) => {
        const inner = child.getBoundingClientRect();
        return (
          inner.width >= box.width - 4 && inner.height >= box.height * 0.85 && inner.height > 0
        );
      }) ?? null;
  }
  return null;
}

function setStyle(doc: Document, css: string) {
  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = STYLE_ID;
    (doc.head ?? doc.documentElement).append(style);
  }
  style.textContent = css;
}

function theme() {
  const root = getComputedStyle(document.documentElement);
  return {
    ink: root.getPropertyValue("--foreground").trim() || "#ededed",
    link: root.getPropertyValue("--primary").trim() || "#4b93f5",
  };
}

/**
 * Picks and applies how a loaded message frame shows, and returns it. In the dark theme a
 * message takes the theme when it sets no colours, or its own dark styles when it ships them;
 * when either leaves any text unreadable, or the message draws its own light design, it shows as
 * its sender drew it on a light sheet. The light theme always shows the light sheet.
 */
export function applyMessageScheme(frame: HTMLIFrameElement, dark: boolean) {
  const doc = frame.contentDocument;
  if (!doc?.body) return "light" satisfies MessageScheme;
  doc.getElementById(STYLE_ID)?.remove();
  const ownDark = forceMedia(doc, "light");
  if (dark) {
    const plain = !setsOwnColours(doc);
    if (plain || ownDark) {
      const { ink, link } = theme();
      forceMedia(doc, "dark");
      setStyle(
        doc,
        `:root{color-scheme:dark;color:${ink}}:where(:root){background-color:transparent}` +
          (plain ? `html{padding:0}a,a *{color:${link}!important}` : ""),
      );
      if (!hasIllegibleText(doc, pageBehind(frame))) {
        return (plain ? "themed" : "dark") satisfies MessageScheme;
      }
      forceMedia(doc, "light");
    }
  }
  setStyle(doc, ":root{color-scheme:light}");
  const edge = edgeColour(doc);
  if (edge) setStyle(doc, `:root{color-scheme:light}:where(:root){background-color:${edge}}`);
  return "light" satisfies MessageScheme;
}
