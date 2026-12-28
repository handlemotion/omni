const DAY_MS = 86_400_000;

const longDate = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

const shortDate = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

/** `"Tuesday, November 3, 2026"` in UTC, so Decision 2 never guesses day-of-week or date math. */
export function formatLongDate(date: Date) {
  return longDate.format(date);
}

/**
 * `"October 12, 2026 (3 weeks ago)"`: the date and its distance from `now`, both stated so the
 * model never does date arithmetic to read "last month", "yesterday", or "Thursday".
 */
export function describeDate(date: Date, now: Date) {
  const days = Math.floor(
    (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) -
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())) /
      DAY_MS,
  );
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  const distance =
    days <= 0
      ? "today"
      : days === 1
        ? "yesterday"
        : days < 14
          ? ago(days, "day")
          : days < 60
            ? ago(Math.floor(days / 7), "week")
            : ago(...calendar(date, now));
  return `${shortDate.format(date)} (${distance})`;
}

const calendar: (date: Date, now: Date) => [number, string] = (date, now) => {
  const months =
    (now.getUTCFullYear() - date.getUTCFullYear()) * 12 +
    now.getUTCMonth() -
    date.getUTCMonth() -
    (now.getUTCDate() < date.getUTCDate() ? 1 : 0);
  return months < 24 ? [months, "month"] : [Math.floor(months / 12), "year"];
};
