import { z } from "zod";

/**
 * `POST /api/mail/attachments/:id/save-to-drive`: copies the attachment
 * once into the folder `parentId` (My files or Shared), or My files' root without one. The answer
 * is Storage's `{ node }` (`StorageNodeResponse`), 201.
 */
export const mailSaveToDriveBodySchema = z.object({
  parentId: z.string().min(1).max(64).optional(),
});

export type MailSaveToDriveBody = z.infer<typeof mailSaveToDriveBodySchema>;

/** The AI views a thread can be filed under (`threads.triage`). */
export const THREAD_LANES = ["needs_reply", "waiting_on_them"] as const;

export type ThreadLane = (typeof THREAD_LANES)[number];

/** Triage at or above this confidence files a thread under its AI view. */
export const TRIAGE_AUTO_FILE_CONFIDENCE = 0.7;

/**
 * `PUT /api/threads/:id/lane`: files the thread in `lane` (`null` clears it) as this member's
 * choice, on a personal or a shared mailbox. 404 when the member cannot see the thread.
 */
export const threadLaneBodySchema = z.object({ lane: z.enum(THREAD_LANES).nullable() });

export type ThreadLaneBody = z.infer<typeof threadLaneBodySchema>;

export interface ThreadLaneResponse {
  triage: ThreadLane | null;
  changed: boolean;
}

export const LABEL_COLORS = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

export const LABEL_ICONS = [
  "tag",
  "receipt",
  "ticket",
  "card",
  "bank",
  "bag",
  "package",
  "plane",
  "calendar",
  "home",
  "work",
  "people",
  "news",
  "book",
  "code",
  "star",
] as const;

export type LabelIcon = (typeof LABEL_ICONS)[number];

export const AI_LABELS = [
  { id: "needs_reply", name: "Needs reply", color: "red" },
  { id: "waiting_on_them", name: "Awaiting reply", color: "blue" },
] as const satisfies readonly { id: ThreadLane; name: string; color: LabelColor }[];

export interface MailLabel {
  id: string;
  name: string;
  /** Optional member-written criteria for what mail belongs under this view. */
  description?: string | null;
  color: LabelColor;
  /** A member's own label only: each client draws the AI ones its own way. */
  icon?: LabelIcon;
  parentId: string | null;
  kind: "ai" | "custom";
}

export interface LabelsResponse {
  labels: MailLabel[];
}

export interface LabelBackfillResponse {
  queued: boolean;
}

const labelName = z.string().trim().min(1).max(60);
const labelDescription = z.string().trim().max(300).nullable().optional();

/**
 * `POST /api/labels`: makes a label, or answers the one with the same name under the same parent
 * (ignoring case), so a retry makes nothing new. `parentId` must be a top-level label. 201 with
 * `{ label }` when made, 200 when it already existed.
 */
export const labelCreateBodySchema = z.object({
  name: labelName,
  description: labelDescription,
  color: z.enum(LABEL_COLORS).optional(),
  icon: z.enum(LABEL_ICONS).optional(),
  parentId: z.string().min(1).max(64).nullable().optional(),
});

export type LabelCreateBody = z.infer<typeof labelCreateBodySchema>;

/** `PATCH /api/labels/:id`: renames, recolours or moves one of the member's labels, or changes its icon. 409 on a clash. */
export const labelUpdateBodySchema = labelCreateBodySchema.partial();

export type LabelUpdateBody = z.infer<typeof labelUpdateBodySchema>;

/**
 * `PUT /api/threads/:id/labels/:labelId` adds one of the member's labels to a thread they can see,
 * `DELETE` takes it off. Both are absolute, so a retry is safe. 404 when either is not theirs.
 */
export interface ThreadLabelResponse {
  labels: string[];
}
