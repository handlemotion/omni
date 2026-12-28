import type { MailLabel } from "./types.ts";

export type LabelColor = MailLabel["color"];
export type LabelIcon = Extract<MailLabel, { kind: "custom" }>["icon"];

/** Each colour's dot (sidebar) and solid pill (rows, thread header), in the order the colour menu offers them. */
export const LABEL_PALETTE = {
  gray: {
    name: "Gray",
    dot: "bg-label-gray-foreground/60",
    pill: "bg-label-gray text-label-gray-foreground",
  },
  red: {
    name: "Red",
    dot: "bg-label-red-foreground/70",
    pill: "bg-label-red text-label-red-foreground",
  },
  orange: {
    name: "Orange",
    dot: "bg-label-orange-foreground/75",
    pill: "bg-label-orange text-label-orange-foreground",
  },
  yellow: {
    name: "Yellow",
    dot: "bg-label-yellow-foreground/75",
    pill: "bg-label-yellow text-label-yellow-foreground",
  },
  green: {
    name: "Green",
    dot: "bg-label-green-foreground/80",
    pill: "bg-label-green text-label-green-foreground",
  },
  teal: {
    name: "Teal",
    dot: "bg-label-teal-foreground/75",
    pill: "bg-label-teal text-label-teal-foreground",
  },
  blue: {
    name: "Blue",
    dot: "bg-label-blue-foreground/75",
    pill: "bg-label-blue text-label-blue-foreground",
  },
  purple: {
    name: "Purple",
    dot: "bg-label-purple-foreground/75",
    pill: "bg-label-purple text-label-purple-foreground",
  },
  pink: {
    name: "Pink",
    dot: "bg-label-pink-foreground/75",
    pill: "bg-label-pink text-label-pink-foreground",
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
