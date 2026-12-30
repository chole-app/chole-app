// "How long to a prize" (Admin → Prizes): estimates made with the real scoring code, so they follow every rule.
// Pure and small enough to run in the browser, where admins try out other numbers.

import { type CompetitionRules, scoreMonth, type ScoringRatings } from "./competition";
import { dayOfMonth, monthEnd, monthOf, monthStart, prevMonth } from "./dates";
import type { RatedMatch } from "./rating/replay";

/** The typical players of the table: visits and different opponents a week. */
export const PROFILES = [
  { visits: 1, opponents: 4 },
  { visits: 2, opponents: 6 },
  { visits: 3, opponents: 8 },
  { visits: 4, opponents: 10 },
] as const;

/** Points for a first match ever come once per opponent, so they say nothing about the pace: left out everywhere. */
const steady = (rules: CompetitionRules): CompetitionRules => ({ ...rules, first_ever_points: 0 });

const MONTH = "2027-02";
const WEEKS = ["01", "08", "15", "22"];
const RUNS = 60;

/** Same numbers every time, so the table doesn't flicker (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Points a month for someone who plays each of `opponents` people once every week, in a new order each time.
 * Half of the opponents are rated high enough for the bonus; they win half their matches in all (36% / 64%).
 */
export function profilePoints(rules: CompetitionRules, opponents: number): number {
  const random = seeded(1);
  const ids = Array.from({ length: opponents }, (_, i) => `o${i}`);
  const rated = (rating: number) => ({ history: [{ playedOn: "2027-01-01", ratedCount: 100, ratingAfter: rating }] });
  const higher = (i: number) => i % 2 === 0;
  const ratings: ScoringRatings = {
    rules: { provisionalMatches: 1 },
    players: { me: rated(5000), ...Object.fromEntries(ids.map((id, i) => [id, rated(higher(i) ? 5000 + rules.upset_gap : 5000 - rules.upset_gap)])) },
  };
  let total = 0;
  for (let run = 0; run < RUNS; run++) {
    const matches: RatedMatch[] = WEEKS.flatMap((day, w) =>
      ids
        .map((id, i) => ({ id, won: random() < (higher(i) ? 0.36 : 0.64), order: random() }))
        .sort((x, y) => x.order - y.order)
        .map((x, j) => ({
          id: `${w}-${String(j).padStart(3, "0")}`,
          playerA: "me",
          playerB: x.id,
          setsA: x.won ? 2 : 1,
          setsB: x.won ? 1 : 2,
          playedOn: `${MONTH}-${day}`,
          createdAt: `${MONTH}-${day}T10:00:00.${String(j).padStart(3, "0")}Z`,
        })),
    );
    total += scoreMonth(MONTH, matches, ratings, steady(rules)).me?.points ?? 0;
  }
  return total / RUNS;
}

/** What the browser needs to score the last months again with other numbers. */
export interface RecentPlay {
  today: string;
  /** Oldest first; the last one is the current month. */
  months: string[];
  matches: RatedMatch[];
  ratings: ScoringRatings;
}

export const RECENT_MONTHS = 6;

/** Only the last months' matches, and of the ratings only the one each month starts from. */
export function recentPlay(today: string, matches: readonly RatedMatch[], result: ScoringRatings): RecentPlay {
  const months = [monthOf(today)];
  while (months.length < RECENT_MONTHS) months.unshift(prevMonth(months[0]));
  const from = monthStart(months[0]);
  const kept = matches.filter((m) => m.playedOn >= from && m.playedOn <= today);
  const ids = new Set(kept.flatMap((m) => [m.playerA, m.playerB]));
  const players: ScoringRatings["players"] = {};
  for (const id of ids) {
    const history = result.players[id]?.history ?? [];
    const starts = months.flatMap((m) => history.findLast((h) => h.playedOn < monthStart(m)) ?? []);
    players[id] = {
      history: [...new Set(starts)].map(({ playedOn, ratedCount, ratingAfter }) => ({ playedOn, ratedCount, ratingAfter })),
    };
  }
  return {
    today,
    months,
    matches: kept.map(({ id, playerA, playerB, setsA, setsB, playedOn, createdAt }) => ({ id, playerA, playerB, setsA, setsB, playedOn, createdAt })),
    ratings: { rules: { provisionalMatches: result.rules.provisionalMatches }, players },
  };
}

/** Each player's points a month over the last months, from the month of their first match in them. Most first. */
export function recentPace(recent: RecentPlay, rules: CompetitionRules): { playerId: string; perMonth: number }[] {
  const { today, months, matches, ratings } = recent;
  const byMonth = months.map((m) => scoreMonth(m, matches, ratings, steady(rules)));
  // The current month counts only for the part of it that has passed.
  const passed = dayOfMonth(today) / dayOfMonth(monthEnd(months[months.length - 1]));
  return Object.keys(ratings.players)
    .map((playerId) => {
      const first = byMonth.findIndex((s) => s[playerId]);
      const points = byMonth.reduce((sum, s) => sum + (s[playerId]?.points ?? 0), 0);
      // Never less than one month, or a single good day would look like a month's pace.
      return { playerId, perMonth: points / Math.max(1, months.length - 1 - first + passed) };
    })
    .filter((x) => x.perMonth > 0)
    .sort((x, y) => y.perMonth - x.perMonth);
}

export type Wait = { unit: "weeks" | "months"; n: number } | null;

/** From zero points to `cost`: whole weeks up to a month, then half months. Null = never. */
export function waitFor(cost: number, perMonth: number): Wait {
  if (perMonth <= 0) return null;
  const months = cost / perMonth;
  if (months < 0.95) return { unit: "weeks", n: Math.max(1, Math.ceil(months * (30.4 / 7) - 0.05)) };
  return { unit: "months", n: months < 12 ? Math.round(months * 2) / 2 : Math.round(months) };
}
