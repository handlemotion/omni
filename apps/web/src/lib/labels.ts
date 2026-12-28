import type { MailLabel } from "./types.ts";

export type LabelColor = MailLabel["color"];
export type LabelIcon = Extract<MailLabel, { kind: "custom" }>["icon"];

/** Each colour's dot (sidebar) and pill (rows), in the order the colour menu offers them. */
export const LABEL_PALETTE = {
  gray: {
    name: "Gray",
    dot: "bg-zinc-400",
    pill: "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300",
  },
  red: { name: "Red", dot: "bg-red-500", pill: "bg-red-500/12 text-red-700 dark:text-red-300" },
  orange: {
    name: "Orange",
    dot: "bg-orange-500",
    pill: "bg-orange-500/12 text-orange-700 dark:text-orange-300",
  },
  yellow: {
    name: "Yellow",
    dot: "bg-amber-400",
    pill: "bg-amber-400/15 text-amber-700 dark:text-amber-300",
  },
  green: {
    name: "Green",
    dot: "bg-emerald-500",
    pill: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  },
  teal: {
    name: "Teal",
    dot: "bg-teal-500",
    pill: "bg-teal-500/12 text-teal-700 dark:text-teal-300",
  },
  blue: {
    name: "Blue",
    dot: "bg-blue-500",
    pill: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  },
  purple: {
    name: "Purple",
    dot: "bg-violet-500",
    pill: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  },
  pink: {
    name: "Pink",
    dot: "bg-pink-500",
    pill: "bg-pink-500/12 text-pink-700 dark:text-pink-300",
  },
} as const satisfies Record<LabelColor, { name: string; dot: string; pill: string }>;

export const LABEL_COLORS = Object.keys(LABEL_PALETTE) as LabelColor[];

type Labelled = { lane?: string | null | undefined; labels?: readonly string[] | undefined };

/** Whether the thread carries `label`: an AI label is its lane, one of yours is in `labels`. */
export const isLabelled = (row: Labelled, label: MailLabel) =>
  label.kind === "ai" ? row.lane === label.id : !!row.labels?.includes(label.id);

/** The labels a row shows, in sidebar order: its AI label (from its lane), then its own ones. */
export function rowLabels(all: MailLabel[] | undefined, row: Labelled) {
  return (all ?? []).filter((label) => isLabelled(row, label));
}
