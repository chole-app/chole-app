// Calendar dates are plain 'YYYY-MM-DD' strings in Asia/Jerusalem (PLAN.md §2 "Time zone").

export const CLUB_TZ = "Asia/Jerusalem";

const ymd = new Intl.DateTimeFormat("en-CA", {
  timeZone: CLUB_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's calendar date at the club, e.g. "2026-12-16". */
export function clubToday(now: Date = new Date()): string {
  return ymd.format(now);
}

const toUtcDay = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day) / 86_400_000;
};

/** Whole days from `from` to `to` (both 'YYYY-MM-DD'); negative if `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return toUtcDay(to) - toUtcDay(from);
}

export function addDays(d: string, n: number): string {
  return new Date((toUtcDay(d) + n) * 86_400_000).toISOString().slice(0, 10);
}

/** "2026-12" for "2026-12-16". */
export const monthOf = (d: string) => d.slice(0, 7);

export const isIsoDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(toUtcDay(d));
