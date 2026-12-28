const DAY_MS = 86_400_000;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * Whole calendar days from `date` to `now` in the device's zone: 0 today, 1 yesterday, negative
 * in the future. A 23- or 25-hour day around a clock change still counts as one.
 */
export const daysAgo = (date: Date, now: Date) =>
  Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);

interface LocaleFormatters {
  time?: Intl.DateTimeFormat;
  weekdayShort?: Intl.DateTimeFormat;
  weekdayLong?: Intl.DateTimeFormat;
  monthDay?: Intl.DateTimeFormat;
  monthDayYear?: Intl.DateTimeFormat;
  month?: Intl.DateTimeFormat;
  monthYear?: Intl.DateTimeFormat;
}

const formattersByLocale = new Map<string, LocaleFormatters>();
const getFormatters = (locale: string | undefined) => {
  const key = locale ?? "";
  let found = formattersByLocale.get(key);
  if (!found) {
    found = {};
    formattersByLocale.set(key, found);
  }
  return found;
};

/** A row's time: the clock today, the weekday within the week, the date before (its year when not this one). */
export function listTime(iso: string, now = new Date(), locale?: string) {
  const date = new Date(iso);
  const ago = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  const fmt = getFormatters(locale);
  if (ago <= 0) {
    fmt.time ??= new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
    return fmt.time.format(date);
  }
  if (ago < 7) {
    fmt.weekdayShort ??= new Intl.DateTimeFormat(locale, { weekday: "short" });
    return fmt.weekdayShort.format(date);
  }
  if (date.getFullYear() === now.getFullYear()) {
    fmt.monthDay ??= new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    return fmt.monthDay.format(date);
  }
  fmt.monthDayYear ??= new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return fmt.monthDayYear.format(date);
}

function dayHeadingFrom(
  iso: string,
  nowStart: number,
  nowYear: number,
  locale: string | undefined,
  fmt: LocaleFormatters,
) {
  const date = new Date(iso);
  const ago = Math.round((nowStart - startOfDay(date)) / DAY_MS);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) {
    fmt.weekdayLong ??= new Intl.DateTimeFormat(locale, { weekday: "long" });
    return fmt.weekdayLong.format(date);
  }
  if (date.getFullYear() === nowYear) {
    fmt.month ??= new Intl.DateTimeFormat(locale, { month: "long" });
    return fmt.month.format(date);
  }
  fmt.monthYear ??= new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });
  return fmt.monthYear.format(date);
}

/** The heading a day's rows sit under: Today, Yesterday, a weekday within the week, then a month. */
export function dayHeading(iso: string, now = new Date(), locale?: string) {
  return dayHeadingFrom(iso, startOfDay(now), now.getFullYear(), locale, getFormatters(locale));
}

export type Sectioned<T> =
  | { kind: "heading"; id: string; label: string }
  | { kind: "row"; id: string; item: T };

/**
 * `items` (newest first) with a heading before each new `dayHeading`. A heading never repeats,
 * even if an out-of-order item comes back to an earlier day: it joins the section it's in.
 */
export function bySection<T>(
  items: readonly T[],
  idOf: (item: T) => string,
  isoOf: (item: T) => string,
  now = new Date(),
  locale?: string,
) {
  const out: Sectioned<T>[] = [];
  const seen = new Set<string>();
  const nowStart = startOfDay(now);
  const nowYear = now.getFullYear();
  const fmt = getFormatters(locale);
  for (const item of items) {
    const label = dayHeadingFrom(isoOf(item), nowStart, nowYear, locale, fmt);
    if (!seen.has(label)) {
      seen.add(label);
      out.push({ kind: "heading", id: `heading:${label}`, label });
    }
    out.push({ kind: "row", id: idOf(item), item });
  }
  return out;
}
