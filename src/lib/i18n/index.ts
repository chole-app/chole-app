import { en, type Dict } from "./en";
import { he } from "./he";

export const LOCALES = ["he", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "he";
export const LANG_COOKIE = "lang";

export const isLocale = (s: unknown): s is Locale => s === "he" || s === "en";
export const dirOf = (l: Locale) => (l === "he" ? "rtl" : "ltr");

const dicts: Record<Locale, Dict> = { he, en };
export const dictFor = (l: Locale): Dict => dicts[l];

/** A player's name in the UI language; Hebrew falls back to the English display_name. */
export function nameIn(
  p: { displayName: string; displayNameHe?: string | null },
  l: Locale,
): string {
  return l === "he" && p.displayNameHe ? p.displayNameHe : p.displayName;
}

/** Case- and niqqud-insensitive search over both names (§9: search matches both). */
export function matchesQuery(p: { displayName: string; displayNameHe?: string | null }, q: string) {
  const norm = (s: string) => s.normalize("NFKD").replace(/[֑-ׇ̀-ͯ]/g, "").toLowerCase();
  const needle = norm(q.trim());
  if (!needle) return true;
  return norm(p.displayName).includes(needle) || norm(p.displayNameHe ?? "").includes(needle);
}

export type { Dict };

/** "2026-02-03" → "3 February" / "3 בפברואר". */
export function formatDay(t: Dict, iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return t.day(d, t.months[m - 1]);
}

/** "2026-12-17" → "Thursday, 17 December" / "יום חמישי, 17 בדצמבר". */
export function longDay(day: string, locale: Locale): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
