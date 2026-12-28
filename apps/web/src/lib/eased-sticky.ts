import { sticky, type StickyOptions } from "./sticky.ts";

const SETTLE_MS = 150;

/**
 * Eases one sticky from the moment it mounts, for one that comes and goes as its list scrolls:
 * `easeStickies` only looks once the page settles. Returns how to stop.
 */
export function easeSticky(el: HTMLElement, options?: StickyOptions) {
  el.dataset.stickyEase = "off";
  return sticky(el, options).destroy;
}

/** Eases every `position: sticky` in the app, the ones later screens mount included. */
export function easeStickies() {
  const all = sticky.all();
  let timer: number | undefined;

  new MutationObserver(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(all.scan, SETTLE_MS);
  }).observe(document.body, { childList: true, subtree: true });
}
