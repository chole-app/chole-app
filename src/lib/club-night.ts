import { addDays, clubTime, clubToday, weekdayOf } from "./dates";

// The Monday CholeX night reminder (PLAN.md §10): the pure date rules.

/**
 * Club hours in which the reminder may go out. Vercel Hobby runs a cron at any minute of its UTC hour, so
 * vercel.json has two Monday runs, 08:xx and 09:xx UTC. Winter: 10:xx (too early, skipped) and 11:xx.
 * Summer: 11:xx, and 12:xx as a backup.
 */
const SEND_HOURS = [11, 12];

/** Start times an admin can set: always after the last send hour, so the reminder never comes too late. */
export const isStartTime = (s: string) => /^(1[4-9]|2[0-3]):[0-5]\d$/.test(s);

const MONDAY = 1;
export const isMonday = (day: string) => weekdayOf(day) === MONDAY;

const hourAt = (now: Date) => Number(clubTime(now.toISOString()).slice(0, 2));

/** The Monday to send for right now, or null outside the sending hours. */
export function reminderDay(now: Date): string | null {
  const today = clubToday(now);
  return isMonday(today) && SEND_HOURS.includes(hourAt(now)) ? today : null;
}

/** The next Mondays whose reminder is still ahead. */
export function upcomingMondays(now: Date, lastSentOn: string | null, count = 4): string[] {
  const today = clubToday(now);
  const over = lastSentOn === today || hourAt(now) > Math.max(...SEND_HOURS);
  const wait = (MONDAY - weekdayOf(today) + 7) % 7 || (over ? 7 : 0);
  return Array.from({ length: count }, (_, i) => addDays(today, wait + i * 7));
}

/** Seconds until the start: a phone that was off until later must not show "tonight" after that. */
export function secondsUntilStart(now: Date, startTime: string): number {
  const minutes = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
  return Math.max(0, (minutes(startTime) - minutes(clubTime(now.toISOString()))) * 60);
}
