/**
 * What each plan allows a workspace. Free lets one person connect any number of their own
 * accounts (no custom domains or email classification). Paid plans are one flat price per
 * workspace, never per member: size bands covering email costs only (Drive stays dormant), and
 * every limit is a hard cap, so a bill never grows past the plan's price. Prices live in Stripe;
 * with billing off there is no plan and no limit at all.
 */
export const PAID_PLAN_KEYS = ["team", "business"] as const;
export type PaidPlanKey = (typeof PAID_PLAN_KEYS)[number];

export const PLAN_KEYS = ["free", ...PAID_PLAN_KEYS] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];

/** The default tier when a workspace has no active paid subscription. */
export const FREE_PLAN = "free" satisfies PlanKey;

/** The plan a free trial runs on by default. */
export const TRIAL_PLAN = "team" satisfies PaidPlanKey;

/** Counted against what the workspace holds now. */
export const CAPS = ["members", "mailboxes", "domains"] as const;
export type Cap = (typeof CAPS)[number];

/** Counted per usage month, then reset. */
export const METERS = ["triage", "assist"] as const;
export type Meter = (typeof METERS)[number];

export interface PlanLimits {
  /** Members plus invitations still open. */
  members: number;
  /** Inboxes, personal and shared; `null` means unlimited connected accounts. */
  mailboxes: number | null;
  /** Custom domains the workspace holds. */
  domains: number;
  /** Emails a model files each month. */
  triage: number;
  /** Drafted replies and asks each month: the expensive model. */
  assist: number;
}

export const PLAN_LIMITS = {
  free: {
    members: 1,
    mailboxes: null,
    domains: 0,
    triage: 0,
    assist: 0,
  },
  team: {
    members: 15,
    mailboxes: 30,
    domains: 5,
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

/** Whether `plan` is a paid tier (not Free). */
export function isPaidPlan(plan: PlanKey): plan is PaidPlanKey {
  return plan !== FREE_PLAN;
}

/** The paid plan a stored subscription's key names. The first plan was one flat plan: today's Startup (`team`). */
export function planKeyOf(stored: string | null | undefined) {
  const plan: PaidPlanKey | null =
    stored === "team" || stored === "omnipresent"
      ? "team"
      : stored === "business"
        ? "business"
        : null;
  return plan;
}
