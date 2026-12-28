import type { MailLabel } from "./types.ts";

export type LabelColor = MailLabel["color"];
export type LabelIcon = Extract<MailLabel, { kind: "custom" }>["icon"];

/** Each colour's dot (sidebar) and solid pill (rows, thread header), in the order the colour menu offers them. */
export const LABEL_PALETTE = {
  gray: {
    name: "Gray",
    dot: "bg-zinc-400",
    pill: "bg-zinc-500 text-white",
  },
  red: { name: "Red", dot: "bg-red-500", pill: "bg-red-600 text-white" },
  orange: {
    name: "Orange",
    dot: "bg-orange-500",
    pill: "bg-orange-600 text-white",
  },
  yellow: {
    name: "Yellow",
    dot: "bg-amber-400",
    pill: "bg-amber-600 text-white",
  },
  green: {
    name: "Green",
    dot: "bg-emerald-500",
    pill: "bg-emerald-600 text-white",
  },
  teal: {
    name: "Teal",
    dot: "bg-teal-500",
    pill: "bg-teal-600 text-white",
  },
  blue: {
    name: "Blue",
    dot: "bg-blue-500",
    pill: "bg-blue-600 text-white",
  },
  purple: {
    name: "Purple",
    dot: "bg-violet-500",
    pill: "bg-violet-600 text-white",
  },
  pink: {
    name: "Pink",
    dot: "bg-pink-500",
    pill: "bg-pink-600 text-white",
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
