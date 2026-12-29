import { cn } from "cn";
import { IconCheck } from "@/components/icons/central";
import { Badge } from "@/components/ui/badge";
import type { useBilling } from "@/hooks/use-billing.ts";
import {
  formatPrice,
  type Interval,
  type PaidPlanKey,
  type PlanChoice,
  type PlanKey,
  planOption,
} from "@/lib/billing.ts";

type Offered = Extract<
  NonNullable<ReturnType<typeof useBilling>["data"]>,
  { enabled: true }
>["plans"][number];

const LIMITS = {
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
};

/** Stand-in plans for a skeleton while the real ones load. */
export const SAMPLE_PLANS: Offered[] = [
  {
    key: "team",
    name: "Wok Startup",
    intervals: ["month", "year"],
    limits: LIMITS.team,
    prices: { month: { amount: 700, currency: "usd" }, year: { amount: 7000, currency: "usd" } },
  },
  {
    key: "business",
    name: "Wok Business",
    intervals: ["month", "year"],
    limits: LIMITS.business,
    prices: { month: { amount: 2000, currency: "usd" }, year: { amount: 20000, currency: "usd" } },
  },
];

const INTERVALS: { id: Interval; label: string }[] = [
  { id: "month", label: "Monthly" },
  { id: "year", label: "Yearly" },
];

const NUMBER = new Intl.NumberFormat();

interface PlanColumn {
  key: PlanKey;
  label: string;
  price: string | null;
  suffix: string | null;
  features: string[];
  isCurrent: boolean;
}

const FREE_FEATURES = [
  "1 member",
  "Unlimited connected accounts",
  "Full inbox, search, and compose",
];

function paidFeatures(limits: Offered["limits"]) {
  const list = [
    `${NUMBER.format(limits.members)} members`,
    limits.mailboxes === null ? "Unlimited inboxes" : `${NUMBER.format(limits.mailboxes)} inboxes`,
  ];
  if (limits.domains > 0) {
    list.push(
      `${NUMBER.format(limits.domains)} custom ${limits.domains === 1 ? "domain" : "domains"}`,
    );
  }
  if (limits.triage > 0) {
    list.push(`${NUMBER.format(limits.triage)} AI triages / mo`);
  }
  if (limits.assist > 0) {
    list.push(`${NUMBER.format(limits.assist)} AI assists / mo`);
  }
  return list;
}

/**
 * Unified pricing card divided into plan columns with a checkmark feature list per tier and
 * neutral selection styling. Pass `free` in onboarding to include the Free tier as the first column.
 */
export function PlanPicker(props: {
  plans: readonly Offered[];
  value: PlanChoice;
  onChange: (next: PlanChoice) => void;
  current?: PlanChoice | null;
  title?: string;
  free?: { selected: boolean; onSelect: () => void };
}) {
  const { plans, value, onChange, current, title, free } = props;
  const yearly = plans.some((plan) => (plan.intervals as readonly Interval[]).includes("year"));
  const offered = plans.filter((plan) =>
    (plan.intervals as readonly Interval[]).includes(value.interval),
  );

  const columns: PlanColumn[] = [
    ...(free
      ? [
          {
            key: "free" as const,
            label: "Free",
            price: "$0",
            suffix: null,
            features: FREE_FEATURES,
            isCurrent: false,
          },
        ]
      : []),
    ...offered.map((plan) => {
      const option = planOption(plan, value.interval);
      const priceObj = plan.prices[value.interval];
      return {
        key: plan.key,
        label: option.label,
        price: priceObj ? formatPrice(priceObj) : null,
        suffix: priceObj ? (value.interval === "year" ? "/yr" : "/mo") : null,
        features: paidFeatures(plan.limits),
        isCurrent: current?.plan === plan.key && current.interval === value.interval,
      };
    }),
  ];

  const toggle = yearly ? (
    <div
      role="radiogroup"
      aria-label="Billing"
      className="inline-flex items-center rounded-full border border-border bg-background p-0.5"
    >
      {INTERVALS.map((option) => {
        const active = value.interval === option.id;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs/3.5 transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
              active ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              const sold = plans.filter((plan) =>
                (plan.intervals as readonly Interval[]).includes(option.id),
              );
              const stays = sold.some((plan) => plan.key === value.plan);
              onChange({
                plan: stays ? value.plan : (sold[0]?.key ?? value.plan),
                interval: option.id,
              });
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  ) : null;

  const gridCols =
    columns.length >= 3
      ? "sm:grid-cols-3"
      : columns.length === 2
        ? "sm:grid-cols-2"
        : "grid-cols-1";

  return (
    <div className="flex flex-col gap-2.5">
      {title ? (
        <div className="sk-section-header min-h-6">
          <h3 className="sk-section-title">{title}</h3>
          {toggle}
        </div>
      ) : (
        <div className="flex justify-start">{toggle}</div>
      )}
      <div role="radiogroup" aria-label="Plan" className={cn("grid grid-cols-1 gap-3", gridCols)}>
        {columns.map((col) => {
          const selected =
            col.key === "free"
              ? free?.selected === true
              : !free?.selected && value.plan === col.key;
          return (
            <button
              key={col.key}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cn(
                "flex flex-col justify-between gap-4 rounded-xl border bg-background p-4 text-start transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-foreground/45" : "border-border hover:border-foreground/25",
              )}
              onClick={() => {
                if (col.key === "free") free?.onSelect();
                else onChange({ plan: col.key satisfies PaidPlanKey, interval: value.interval });
              }}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-foreground">{col.label}</span>
                    {col.isCurrent && <Badge intent="secondary">Current</Badge>}
                  </div>
                  <span
                    aria-hidden
                    className={cn(
                      "inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-transparent",
                    )}
                  >
                    {selected && <IconCheck className="size-2.5" />}
                  </span>
                </div>
                {col.price && (
                  <div className="flex items-baseline gap-0.5 tabular-nums">
                    <span className="text-lg font-medium text-foreground">{col.price}</span>
                    {col.suffix && (
                      <span className="text-xs text-muted-foreground">{col.suffix}</span>
                    )}
                  </div>
                )}
              </div>
              <ul className="flex flex-col gap-1.5 border-t border-border pt-3 text-xs/4 text-muted-foreground">
                {col.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-1.5">
                    <IconCheck
                      aria-hidden
                      className="mt-0.5 size-3 shrink-0 text-subtle-foreground"
                    />
                    <span className="tabular-nums">{feature}</span>
                  </li>
                ))}
              </ul>
            </button>
          );
        })}
      </div>
    </div>
  );
}
