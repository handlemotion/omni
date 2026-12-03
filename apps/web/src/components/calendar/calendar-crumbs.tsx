import { useState } from "react";
import { IconChevronDown, IconChevronRight } from "@/components/icons/central";
import { Button } from "@/components/ui/button";
import { Heading } from "@/components/ui/heading";
import { Popover, PopoverRoot, PopoverTriggerPart } from "@/components/ui/popover";
import { MiniMonth } from "./mini-month.tsx";
import { startOfWeek, type CalendarView } from "@/lib/calendar-grid.ts";

const monthYear = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: "short" });

const DEPTH = { month: 0, week: 1, day: 2 } as const;

/** The ISO week number of `date`. */
export function isoWeek(date: Date) {
  const day = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  return Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
}

/**
 * Where the calendar is, as crumbs that deepen with the view: the month, then its week, then the
 * day. An earlier crumb zooms out to it; `M`, `W` and `D` pick the view. The last crumb, where
 * you are, opens a month to pick a day from (`MiniMonth`), which closes once a day is picked.
 */
export function CalendarCrumbs(props: {
  view: CalendarView;
  anchor: Date;
  onView: (view: CalendarView) => void;
}) {
  const depth = DEPTH[props.view];
  const crumbs = [
    { view: "month" as const, label: monthYear.format(props.anchor) },
    { view: "week" as const, label: `W${isoWeek(startOfWeek(props.anchor))}` },
    {
      view: "day" as const,
      label: `${weekdayName.format(props.anchor)} ${props.anchor.getDate()}`,
    },
  ].slice(0, depth + 1);
  const [open, setOpen] = useState(false);
  return (
    <PopoverRoot open={open} onOpenChange={setOpen}>
      <Heading className="-ms-1.5 flex min-w-0 items-center gap-0.5 text-md">
        {crumbs.map((crumb, at) => {
          const last = at === crumbs.length - 1;
          return (
            <span key={crumb.view} className="flex min-w-0 items-center gap-0.5">
              {at > 0 && (
                <IconChevronRight
                  aria-hidden
                  className="size-3.5 shrink-0 text-subtle-foreground"
                />
              )}
              {last ? (
                <PopoverTriggerPart
                  render={
                    <Button intent="plain" size="sm" className="gap-1 px-1.5 text-md tabular-nums">
                      {crumb.label}
                      <IconChevronDown aria-hidden className="size-3.5 text-subtle-foreground" />
                    </Button>
                  }
                />
              ) : (
                <Button
                  intent="plain"
                  size="sm"
                  onPress={() => props.onView(crumb.view)}
                  className="px-1.5 text-md text-muted-foreground tabular-nums hover:text-foreground"
                >
                  {crumb.label}
                </Button>
              )}
            </span>
          );
        })}
      </Heading>
      <Popover aria-label="Pick a day" placement="bottom start" className="w-64 pb-2">
        <MiniMonth onPick={() => setOpen(false)} />
      </Popover>
    </PopoverRoot>
  );
}
