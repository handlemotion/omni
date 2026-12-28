/**
 * A window floating over the page (the composer): lifted by its shadow and, in dark,
 * by a lighter fill, which everything drawn on `background` inside it takes too.
 */
export const ISLAND =
  "overflow-hidden bg-overlay [--background:var(--overlay)] [--border:var(--overlay-border)] shadow-(--shadow-overlay)";
