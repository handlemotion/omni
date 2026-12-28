/**
 * What each plan allows a workspace. One flat price per workspace, never per member: a plan is
 * a size band covering email costs only (Drive stays dormant), and every limit is a hard cap, so
 * a bill never grows past the plan's price. Prices live in Stripe; with billing off there is no
 * plan and no limit at all.
 */
export const PLAN_KEYS = ["team", "business"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

/** The plan a free trial runs on, and whose caps a workspace sets up under before it has one. */
export const TRIAL_PLAN = "team" satisfies PlanKey;

/** Counted against what the workspace holds now. */
export const CAPS = ["members", "mailboxes", "domains"] as const;
export type Cap = (typeof CAPS)[number];

/** Counted per usage month, then reset. */
export const METERS = ["triage", "assist"] as const;
export type Meter = (typeof METERS)[number];

export interface PlanLimits {
  /** Members plus invitations still open. */
  members: number;
  /** Inboxes, personal and shared. */
  mailboxes: number;
  /** Custom domains the workspace holds. */
  domains: number;
  /** Emails a model files each month. */
  triage: number;
  /** Drafted replies and asks each month: the expensive model. */
  assist: number;
}

export const PLAN_LIMITS = {
  team: {
    members: 10,
    mailboxes: 20,
    domains: 3,
    triage: 10_000,
    assist: 75,
  },
  business: {
    members: 50,
    mailboxes: 100,
    domains: 10,
    triage: 30_000,
    assist: 200,
  },
} as const satisfies Record<PlanKey, PlanLimits>;

/** The plan a stored subscription's key names. The first plan was one flat plan: today's Startup (`team`). */
export function planKeyOf(stored: string | null | undefined) {
  const plan: PlanKey | null =
    stored === "team" || stored === "omnipresent"
      ? "team"
      : stored === "business"
        ? "business"
        : null;
  return plan;
}
