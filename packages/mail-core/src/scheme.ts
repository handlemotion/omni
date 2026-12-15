/** A colour as a browser computes it: sRGB channels 0–255, alpha 0–1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

/**
 * Below this contrast ratio, text and the ground behind it are both dark or both light: the
 * half-themed email we never show. Lower than WCAG's 4.5 on purpose: designed muted greys pass,
 * dark-on-dark does not.
 */
export const MIN_SCHEME_CONTRAST = 2.5;

const CHANNELS = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i;
const SRGB = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i;

const alpha = (raw: string | undefined) =>
  raw === undefined ? 1 : raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw);

/**
 * A computed colour (`rgb(…)`, `rgba(…)`, `color(srgb …)`, `transparent`, or a hex), or null
 * for one this can't read (another colour space, a keyword), which callers treat as unknown.
 */
export function parseColor(value: string) {
  const text = value.trim();
  if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 } satisfies Rgba;
  const hex = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(text)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    const n = Number.parseInt(full, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 } satisfies Rgba;
  }
  const rgb = CHANNELS.exec(text);
  if (rgb) {
    return {
      r: Number(rgb[1]),
      g: Number(rgb[2]),
      b: Number(rgb[3]),
      a: alpha(rgb[4]),
    } satisfies Rgba;
  }
  const srgb = SRGB.exec(text);
  if (srgb) {
    const [r, g, b] = [srgb[1], srgb[2], srgb[3]].map((c) => Number(c) * 255) as [
      number,
      number,
      number,
    ];
    return { r, g, b, a: alpha(srgb[4]) } satisfies Rgba;
  }
  return null;
}

/** `top` painted over `under`. */
export function composite(top: Rgba, under: Rgba) {
  const a = top.a + under.a * (1 - top.a);
  if (a === 0) return { r: 0, g: 0, b: 0, a: 0 } satisfies Rgba;
  const mix = (t: number, u: number) => (t * top.a + u * under.a * (1 - top.a)) / a;
  const blended: Rgba = {
    r: mix(top.r, under.r),
    g: mix(top.g, under.g),
    b: mix(top.b, under.b),
    a,
  };
  return blended;
}

const linear = (c: number) => {
  const s = c / 255;
  return s <= 0.039_28 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

function luminance({ r, g, b }: Rgba) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio of two opaque colours, 1 to 21. */
export function contrastRatio(a: Rgba, b: Rgba) {
  const [hi, lo] = [luminance(a), luminance(b)].toSorted((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SCHEME_FEATURE = /\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi;

/** Whether a media query list asks for a colour scheme. */
export const asksScheme = (mediaText: string) =>
  /prefers-color-scheme\s*:\s*(dark|light)/i.test(mediaText);

/**
 * A media query list with each `(prefers-color-scheme: …)` replaced by a condition that is
 * always true when it names `scheme` and always false when it doesn't, so a message's own
 * dark styles apply exactly when the reader chooses them, whatever the OS or the frame reports.
 */
export function forceColorScheme(mediaText: string, scheme: "light" | "dark") {
  return mediaText.replace(SCHEME_FEATURE, (_, named: string) =>
    named.toLowerCase() === scheme ? "(width >= 0px)" : "(width < 0px)",
  );
}
