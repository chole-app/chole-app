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

const hm = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLUB_TZ,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** "HH:MM" in club time (Asia/Jerusalem), e.g. "20:15". */
export function clubTime(iso: string): string {
  return hm.format(new Date(iso));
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

export function isIsoDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number);
  if (y < 1970 || m < 1 || m > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, day));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day;
}
