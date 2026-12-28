/** "Nov 12" */
export const DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

/** "Nov 12, 2026" */
export const DAY_YEAR = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** "3:04 PM" */
export const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

let dayStart = 0;
let dayEnd = 0;

function todayBounds() {
  const now = Date.now();
  if (now >= dayStart && now < dayEnd) return { dayStart, dayEnd };
  const d = new Date(now);
  dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  dayEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  return { dayStart, dayEnd };
}

/** A list row's date: the time today, the day before. */
export function rowTime(iso: string) {
  const ms = Date.parse(iso);
  const { dayStart: start, dayEnd: end } = todayBounds();
  return (ms >= start && ms < end ? TIME : DAY).format(ms);
}

/** How long ago, in the largest whole unit: "now", "5m ago", "3h ago", "226d ago". */
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
