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

/** "2026-12-16 20:15" in club time, for exports. */
export const clubDateTime = (iso: string) => `${clubToday(new Date(iso))} ${clubTime(iso)}`;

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

/** 0 = Sunday .. 6 = Saturday for a 'YYYY-MM-DD' club-local date. */
export function weekdayOf(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

/** 1..31 day of month for a 'YYYY-MM-DD' date. */
export function dayOfMonth(d: string): number {
  return Number(d.slice(8, 10));
}

/** Sunday of the Sun–Sat week containing `d`. */
export function weekStart(d: string): string {
  return addDays(d, -weekdayOf(d));
}

/** Saturday of the Sun–Sat week starting on `sunday`. */
export function weekEnd(sunday: string): string {
  return addDays(sunday, 6);
}

/** Sunday of the completed week before the week containing `today`. */
export function prevWeekStart(today: string): string {
  return addDays(weekStart(today), -7);
}

/** First calendar day ('YYYY-MM-01') of month `ym` ('YYYY-MM'). */
export function monthStart(ym: string): string {
  return `${ym}-01`;
}

/** Last calendar day ('YYYY-MM-DD') of month `ym` ('YYYY-MM'). */
export function monthEnd(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Previous calendar month ('YYYY-MM') before `ym`. */
export function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** Next calendar month ('YYYY-MM') after `ym`. */
export function nextMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function isIsoMonth(s: string): boolean {
  if (!/^\d{4}-\d{2}$/.test(s)) return false;
  const [y, m] = s.split("-").map(Number);
  return y >= 1970 && m >= 1 && m <= 12;
}
