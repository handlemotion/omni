const MONTH = new Intl.DateTimeFormat(undefined, { month: "long" });
const MONTH_YEAR = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

const monthLabels = new Map<number, string>();
const monthYearLabels = new Map<number, string>();

function formatMonth(date: Date, year: number, month: number, sameYear: boolean) {
  if (sameYear) {
    let label = monthLabels.get(month);
    if (!label) {
      label = MONTH.format(date);
      monthLabels.set(month, label);
    }
    return label;
  }
  const key = year * 12 + month;
  let label = monthYearLabels.get(key);
  if (!label) {
    label = MONTH_YEAR.format(date);
    monthYearLabels.set(key, label);
  }
  return label;
}

interface GroupBounds {
  today: number;
  yesterday: number;
  thisWeek: number;
  lastWeek: number;
  nowYear: number;
  nowMonth: number;
}

function boundsFor(now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  const sinceMonday = (now.getDay() + 6) % 7;
  return {
    today: new Date(year, month, day).getTime(),
    yesterday: new Date(year, month, day - 1).getTime(),
    thisWeek: new Date(year, month, day - sinceMonday).getTime(),
    lastWeek: new Date(year, month, day - sinceMonday - 7).getTime(),
    nowYear: year,
    nowMonth: month,
  };
}

function labelFor(iso: string, bounds: GroupBounds) {
  const ms = Date.parse(iso);
  if (ms >= bounds.today) return "Today";
  if (ms >= bounds.yesterday) return "Yesterday";
  if (ms >= bounds.thisWeek) return "This week";
  if (ms >= bounds.lastWeek) return "Last week";
  const date = new Date(ms);
  const year = date.getFullYear();
  const month = date.getMonth();
  if (year === bounds.nowYear && month === bounds.nowMonth) return "This month";
  return formatMonth(date, year, month, year === bounds.nowYear);
}

/** The group a date falls in, seen from `now`. Weeks start on Monday. */
export function dateGroup(iso: string, now = new Date()) {
  return labelFor(iso, boundsFor(now));
}

export interface DateGroup<T> {
  /** Unique within the list: a label can repeat if the rows are not in date order. */
  id: string;
  label: string;
  rows: T[];
}

/** Consecutive rows that share a group, in their own order. */
export function groupByDate<T>(rows: T[], date: (row: T) => string, now = new Date()) {
  const bounds = boundsFor(now);
  const groups: DateGroup<T>[] = [];
  for (const row of rows) {
    const label = labelFor(date(row), bounds);
    const last = groups.at(-1);
    if (last?.label === label) last.rows.push(row);
    else groups.push({ id: `${label}:${groups.length}`, label, rows: [row] });
  }
  return groups;
}
