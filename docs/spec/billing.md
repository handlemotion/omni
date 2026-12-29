# Billing: Free for your own accounts, one flat price per workspace, a week's trial, and hard caps

Nov 22, 2026 · Agreed · Replaces the one flat plan in `docs/spec/v1.md` ("Since built")

## Summary

Wok has a **Free** tier for one person connecting any number of their own accounts (Gmail today,
Outlook when added), with no custom domains and no AI email classification. Paid plans are billed
per workspace, never per member, the way Google Workspace and Skiff were meant to feel for a small
team: one modest price, no bill that grows with every hire. A workspace gets one free week to try a
paid plan, then pays or drops back to Free. Two paid plans are email-only size bands, **Startup**
(internal key `team`) and **Business**, and every limit is a hard cap, so a bill is the plan's price
and nothing more. Anyone who wants everything free hosts it themselves (billing is off unless Stripe
is configured). Drive stays dormant with overage billing paused.

## Plans

| | Free (`free`) | Startup (`team`) | Business (`business`) |
| --- | --- | --- | --- |
| Price | $0 | $7 a month, $70 a year | $20 a month, $200 a year |
| Members (open invitations count) | 1 | 15 | 50 |
| Inboxes, personal and shared | Unlimited connected accounts | 30 | 100 |
| Custom domains | 0 | 5 | 10 |
| AI-triaged emails a month | 0 | 10,000 | 30,000 |
| Drafted replies and asks a month | 0 | 75 | 200 |

Past 50 members a workspace talks to us. Amounts live in Stripe; the limits are `PLAN_LIMITS` in
`packages/contracts/src/plans.ts`, the one place they are written.

**Why these numbers.** Free costs almost nothing per user because it only syncs their own connected
accounts with no AI calls and no custom-domain hosting. Startup at `$7/mo` (`$70/yr`) undercuts
Google Workspace Business Starter (`$8.40/user/mo`, `$7/user/mo` annual) even for one person while
staying flat for up to 15 members. Purelymail charges nothing per seat (`$0.56` per compressed GB
per year, `~$0.03/1k` received, `~$0.23/1k` sent), so seats, inboxes and domains can be generous
while the variable AI meters stay bounded. After Stripe's fee (`~$6.50/mo` on Startup and
`~$19.12/mo` on Business), worst-case AI at 100% of every cap is `~$5.25/mo` on Startup (`$3`
triage at `$0.0003`, `$2.25` assist at `$0.03`) and `~$15/mo` on Business (`$9` triage, `$6`
assist), plus `~$1–3/mo` mail. Most workspaces use a fraction of their limits. Meetings are removed
and Drive overage billing is paused while Drive stays dormant.

## The trial and what happens without a paid plan

- **Free by default.** Every workspace without an active paid subscription is on **Free**
  (`plan: "free"`, `readOnly: false`). Mail is fully writable (read, send, archive, reply, connect
  unlimited Gmail accounts). Custom domains (`0`), custom-domain mailbox provisioning, inviting
  teammates past `1` member, and AI email classification (triage, lane re-checks, custom view
  backfill, assists) are unavailable until the workspace starts a trial or subscribes.
- **A week's trial, no card.** An owner or admin starts it (`POST /api/billing/trial`, Startup by
  default or Business), once per workspace and once per account, ever. It is a Stripe
  subscription in `trialing`: the paid plan's limits apply, and it ends cancelled unless a card is
  added. `BILLING_TRIAL_DAYS` sets the length (default 7; `0`: no trial).
- **Lapsed or cancelled paid plan: drops to Free.** Mail stays writable and nothing the workspace
  already holds is taken away (existing custom domains, mailboxes and members stay), while adding
  new custom domains, custom-domain mailboxes or members past Free's caps is refused
  (`402 PLAN_LIMIT`) and AI classification pauses.
- **Company onboarding.** Setting up a company with a custom domain starts a trial or chooses a
  paid plan before the Domain step (`Workspace -> Plan -> Domain -> Records -> Inbox -> Team`), and
  `POST /api/onboarding/complete` requires a paid plan or trial.
- **A Personal space is on Free until it upgrades.** It can connect unlimited personal accounts and
  use mail immediately with no trial or card, and can start the one trial or subscribe whenever it
  wants custom domains, teammates or AI classification (see "One kind of workspace").

## How the limits behave

- **Caps count what the workspace holds now**: members (and invitations still open), inboxes that
  are not disabled (unlimited on Free for connected accounts; custom-domain mailbox provisioning
  requires a paid plan), and domains verified or with a claim still pending. Adding one past the
  cap answers `402 PLAN_LIMIT` with `details: { cap, max, held, plan }`. Nothing is checked on
  reads, edits or removals, and nothing a workspace holds is taken away: one over a cap after a
  move down (or drop to Free) keeps it all and only adds once back under.
- **Caps are checked before the create**, outside its transaction (members are written by Better
  Auth, inboxes by the mail service). Two admins adding at the same instant can pass a cap by one;
  that is accepted. Accepting an invitation checks the member cap again.
- **Meters count per usage month**, the plan's billing period. On Free (`triage: 0`, `assist: 0`),
  AI classification and assists do not run. On paid plans, each costly thing is claimed once by
  what it was done to (an email, a draft), under a per-workspace lock, before the costly call runs:
  a retried or redelivered job never counts twice, and concurrent jobs cannot overshoot. Past the
  month's allowance, triage pauses until the next month (mail still arrives), and a route answers
  `402 ALLOWANCE_REACHED` with `details.resetsAt`.

## Where each limit is enforced

One decision, `planOf` in `@omni/db`: a subscription in good standing (`active`, `trialing`,
`past_due`) gives its paid plan, a paid one Wok cannot name is Startup (`team`), anything else is
`free`. The Worker's `entitlements` adds the usage month and `paid` flag; `requireCap` /
`capRefusal`, `gateMeter` / `requireMeter` / `hasAllowance`, `canClassify`, and `hasPaidPlan` are
the guards. Each cap is counted in one place, `capUsage`.

| Limit | Checked at |
| --- | --- |
| Members | Better Auth's `beforeCreateInvitation`, `beforeAddMember`, `beforeAcceptInvitation`; `POST /workspace/invitations` before it makes the invitee's inbox; accepting a join request |
| Inboxes | `provisionMailbox` (refuses custom-domain mailboxes on Free, enforces `mailboxes` cap on paid plans); the mail service when a Gmail account lands in a workspace (`planCaps` on the connect call: unlimited on Free, capped on paid plans) |
| Domains | `POST /onboarding/domains`, unless the workspace already claims that domain; `POST /onboarding/domains/:id/transfer`, unless the destination already holds it |
| Email classification | `gateTriage` in the AI job; `canClassify` in lane re-check (`recheckThread`) and custom view backfill (`queueBackfill` and `consumeLabelBackfill`) |
| Drafts and asks | `gateMeter` with `assist`, before the model runs when drafted replies ship |

## Moving between plans

- Free to a paid plan is a trial (above) or Stripe Checkout (`POST /api/billing/checkout` with
  `plan` and `interval`).
- Paid plan to paid plan is `POST /api/billing/plan`: the subscription's plan item is swapped in
  place. A move up (a bigger plan, or yearly) is invoiced at once with proration and applies only
  once that invoice is paid (`payment_behavior: pending_if_incomplete`), so a failing card never
  unlocks the bigger plan; it answers `pending: true`. A move down is credited on the next invoice
  and applies at once. A yearly plan carries no metered price, so moving to one stops extra storage
  being billed. A subscription with a schedule is changed in the portal.
- Cancelling is in the portal; the paid plan ends with its period, and the workspace drops to Free.
- Stripe is the authority: the webhook and the daily reconcile map each subscription's price to
  its plan, so a change made in Stripe's dashboard or portal lands too.

## Stripe

One product per plan, each with a monthly and an optional yearly price; extra storage is its own
metered price on a Billing Meter. Config is ids only: `STRIPE_PRICE_MONTHLY` /
`STRIPE_PRICE_YEARLY` (Team, the names from before there were tiers),
`STRIPE_PRICE_BUSINESS_MONTHLY` / `STRIPE_PRICE_BUSINESS_YEARLY`, the storage pair and
`BILLING_TRIAL_DAYS` (`docs/self-hosting.md`). With no `STRIPE_SECRET_KEY` there is no plan and no
limit.

## Not yet

- The `assist` meter has no caller until drafted replies ship; it must call `gateMeter` before
  the model runs.
- Disputes, refunds and early fraud warnings from Stripe are not handled yet.

## One kind of workspace

A Personal space is the workspace Wok makes for a person (Just me, mail on an address no company
claims, a Drive item shared with them). It is a workspace like any other: it takes invitations,
teams, shared inboxes, Talk and a Shared drive, and an owner may delete it. It has a plan,
caps and meters, and without a trial or a plan it is read-only. Someone who was only shared a
file never pays: a shared item is read and changed under the sharing workspace's plan
(`/api/storage/shared`), never their own.

What still sets one apart is where it comes from, not what it may do:

- `personal_spaces` names each person's own one, so mail and shared files have somewhere to
  land, and it is made on demand (`v1.md`).
- Onboarding's status leaves it out (`organization: null`), so "Set up a company" from it starts
  a new workspace instead of resuming this one, and setting up a mailbox there by address makes
  it the person's own.
- Without billing, `STORAGE_PERSONAL_GB` still caps it.

## Plan

1. **Plans and limits**: catalog, usage meters, guards, tiers in Stripe, the trial, moves between
   plans.
2. **Web billing screens**: plan and trial, usage, plan changes, refusals that point to billing.
3. **One kind of workspace**: remove every Personal-space difference.
