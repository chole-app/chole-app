// Monthly competition (PLAN.md §11b): points, places and draws. Pure: no clock, database or randomness.

import { dayOfMonth, monthOf, monthStart } from "./dates";
import { compareMatches, type RatedMatch, type ReplayResult } from "./rating/replay";

/** Number settings: the allowed range of each (the database checks the same bounds) and its default. */
export const COMPETITION_NUMBERS = {
  match_points: { min: 0, max: 20, def: 2 },
  win_points: { min: 0, max: 20, def: 1 },
  first_opponent_points: { min: 0, max: 20, def: 2 },
  first_ever_points: { min: 0, max: 20, def: 2 },
  week_opponent_points: { min: 0, max: 20, def: 1 },
  week_points: { min: 0, max: 20, def: 2 },
  upset_points: { min: 0, max: 20, def: 2 },
  upset_gap: { min: 1, max: 1000, def: 50 },
  weekly_limit: { min: 1, max: 50, def: 3 },
  opponent_limit: { min: 1, max: 50, def: 2 },
  draw1_places: { min: 1, max: 50, def: 3 },
  draw2_places: { min: 1, max: 50, def: 4 },
  rest_months: { min: 0, max: 12, def: 1 },
  membership_discount_pct: { min: 1, max: 100, def: 50 },
  drinks_ils: { min: 1, max: 1000, def: 30 },
  replacement_ils: { min: 1, max: 1000, def: 50 },
} as const;

export type CompetitionNumber = keyof typeof COMPETITION_NUMBERS;
export const COMPETITION_NUMBER_KEYS = Object.keys(COMPETITION_NUMBERS) as CompetitionNumber[];

/** What scoring and prizes need; stored with each draw. */
export type CompetitionRules = Record<CompetitionNumber, number>;

export interface CompetitionConfig extends CompetitionRules {
  /** Off: only admins see the competition. */
  visible: boolean;
  /** 'YYYY-MM' */
  first_month: string;
  /** Club staff: don't compete, but matches against them count. */
  excluded_players: string[];
}

export const DEFAULT_COMPETITION_RULES = Object.fromEntries(
  COMPETITION_NUMBER_KEYS.map((k) => [k, COMPETITION_NUMBERS[k].def]),
) as CompetitionRules;

export type PartKind = "match" | "win" | "first" | "everFirst" | "weekFirst" | "upset";
/** Why a match gave no match points: the weekly limit, or the weekly limit against one opponent. */
export type SkipReason = "week" | "opponent";
export type DrawNo = 1 | 2 | 3;
export type Prize = "membership" | "shirt" | "drinks" | "replacement";
export const PRIZES: readonly Prize[] = ["membership", "shirt", "drinks", "replacement"];

export interface ScoredMatch {
  matchId: string;
  opponentId: string;
  playedOn: string;
  won: boolean;
  setsFor: number;
  setsAgainst: number;
  parts: { kind: PartKind; points: number }[];
  points: number;
  skipped: SkipReason | null;
}

export interface ScoredWeek {
  /** 0–3: days 1–7, 8–14, 15–21, 22–end of the month. */
  week: number;
  /** Matches counted towards the weekly limit. */
  counted: number;
  /** Points for playing at all this week. */
  bonus: number;
  /** All of the week's points, bonus included. */
  points: number;
  /** Oldest first. */
  matches: ScoredMatch[];
}

export interface Score {
  playerId: string;
  points: number;
  /** Different opponents this month (the tie-breaker). */
  opponents: number;
  wins: number;
  weeks: ScoredWeek[];
}

export interface Standing extends Score {
  place: number;
  draw: DrawNo;
  /** Won the membership recently, so not in draw 1. */
  resting: boolean;
}

export interface Winner {
  draw: DrawNo;
  playerId: string;
  place: number;
  points: number;
  prize: Prize;
}

export const weekOfMonth = (day: string) => Math.min(3, Math.floor((dayOfMonth(day) - 1) / 7));

/** Everyone's points in `month`, from the matches that count for the ratings. */
export function scoreMonth(
  month: string,
  matches: readonly RatedMatch[],
  result: ReplayResult,
  rules: CompetitionRules,
): Record<string, Score> {
  const start = monthStart(month);
  // Rating at the start of the month; null for players who weren't ranked yet (provisional or new).
  const startRating = new Map<string, number | null>();
  const ratingAtStart = (id: string) => {
    if (!startRating.has(id)) {
      const last = result.players[id]?.history.findLast((h) => h.playedOn < start);
      startRating.set(id, last && last.ratedCount >= result.rules.provisionalMatches ? Math.round(last.ratingAfter) : null);
    }
    return startRating.get(id)!;
  };

  const scores: Record<string, Score> = {};
  const counted: Record<string, Record<string, number>> = {};
  const met: Record<string, Set<string>> = {};
  const upsets: Record<string, Set<string>> = {};
  // Every pair that has already played each other, before this month and then as the month goes on.
  const pair = (m: RatedMatch) => [m.playerA, m.playerB].sort().join(" ");
  const everMet = new Set(matches.filter((m) => m.playedOn < start).map(pair));

  const add = (m: RatedMatch, me: string, opp: string, setsFor: number, setsAgainst: number, newPair: boolean) => {
    const s = (scores[me] ??= { playerId: me, points: 0, opponents: 0, wins: 0, weeks: [] });
    const vs = (counted[me] ??= {});
    const n = weekOfMonth(m.playedOn);
    let week = s.weeks.find((w) => w.week === n);
    if (!week) {
      week = { week: n, counted: 0, bonus: rules.week_points, points: rules.week_points, matches: [] };
      s.weeks.push(week);
      s.points += rules.week_points;
    }
    const won = setsFor > setsAgainst;
    const skipped: SkipReason | null =
      week.counted >= rules.weekly_limit ? "week" : week.matches.filter((x) => x.opponentId === opp && !x.skipped).length >= rules.opponent_limit ? "opponent" : null;
    const parts: ScoredMatch["parts"] = [];
    if (!skipped) {
      parts.push({ kind: "match", points: rules.match_points });
      if (won) parts.push({ kind: "win", points: rules.win_points });
      if (!vs[opp]) parts.push({ kind: "first", points: rules.first_opponent_points });
      vs[opp] = (vs[opp] ?? 0) + 1;
      week.counted++;
    }
    // Their first match ever, also over the limits.
    if (newPair) parts.push({ kind: "everFirst", points: rules.first_ever_points });
    // The week's first match against each opponent, also for a match over the limits.
    if (!week.matches.some((x) => x.opponentId === opp)) parts.push({ kind: "weekFirst", points: rules.week_opponent_points });
    // For playing someone rated well above, win or lose: once a month per opponent, also over the limits.
    if (!upsets[me]?.has(opp)) {
      const mine = ratingAtStart(me);
      const theirs = ratingAtStart(opp);
      if (mine !== null && theirs !== null && theirs - mine >= rules.upset_gap) {
        (upsets[me] ??= new Set()).add(opp);
        parts.push({ kind: "upset", points: rules.upset_points });
      }
    }
    const kept = parts.filter((p) => p.points > 0);
    const points = kept.reduce((sum, p) => sum + p.points, 0);
    week.matches.push({ matchId: m.id, opponentId: opp, playedOn: m.playedOn, won, setsFor, setsAgainst, parts: kept, points, skipped });
    week.points += points;
    s.points += points;
    if (won) s.wins++;
    (met[me] ??= new Set()).add(opp);
    s.opponents = met[me].size;
  };

  for (const m of matches.filter((x) => monthOf(x.playedOn) === month).sort(compareMatches)) {
    const newPair = !everMet.has(pair(m));
    everMet.add(pair(m));
    add(m, m.playerA, m.playerB, m.setsA, m.setsB, newPair);
    add(m, m.playerB, m.playerA, m.setsB, m.setsA, newPair);
  }
  return scores;
}

/** Places of draw `n`: [first, last]. Draw 3 is everyone below draw 2, so it has no last place. */
export function drawPlaces(rules: CompetitionRules, n: DrawNo): [number, number | null] {
  const a = rules.draw1_places;
  const b = a + rules.draw2_places;
  return n === 1 ? [1, a] : n === 2 ? [a + 1, b] : [b + 1, null];
}

/**
 * The table. `eligible`: who competes. `resting`: recent membership winners, who can't take a place in draw 1
 * and move to the second draw however many points they have.
 * Ties: more different opponents, then more wins, then name.
 */
export function standings(
  scores: Record<string, Score>,
  rules: CompetitionRules,
  eligible: ReadonlyMap<string, string>,
  resting: ReadonlySet<string>,
): Standing[] {
  const sorted = Object.values(scores)
    .filter((s) => eligible.has(s.playerId) && s.points > 0)
    .sort(
      (x, y) =>
        y.points - x.points ||
        y.opponents - x.opponents ||
        y.wins - x.wins ||
        eligible.get(x.playerId)!.localeCompare(eligible.get(y.playerId)!),
    );
  const first = sorted.filter((s) => !resting.has(s.playerId)).slice(0, rules.draw1_places);
  const inFirst = new Set(first);
  const last2 = rules.draw1_places + rules.draw2_places;
  return [
    ...first.map((s, i) => ({ ...s, place: i + 1, draw: 1 as const, resting: false })),
    ...sorted
      .filter((s) => !inFirst.has(s))
      .map((s, i) => {
        const place = rules.draw1_places + 1 + i;
        const draw: DrawNo = place <= last2 ? 2 : 3;
        return { ...s, place, draw, resting: resting.has(s.playerId) };
      }),
  ];
}

/** A player's chance in their draw, 0–1: every point is a ticket. */
export function chanceOf(table: readonly Standing[], s: Standing): number {
  const total = table.reduce((sum, x) => (x.draw === s.draw ? sum + x.points : sum), 0);
  return total ? s.points / total : 0;
}

/** Points missing to the last place of the next better draw, or null when there is none to reach. */
export function gapToBetterDraw(
  table: readonly Standing[],
  s: Standing,
): { place: number; points: number } | null {
  if (s.draw === 1 || (s.draw === 2 && s.resting)) return null;
  const target = table.findLast((x) => x.draw === s.draw - 1);
  return target ? { place: target.place, points: Math.max(0, target.points - s.points) } : null;
}

/**
 * One winner per draw. `ticket(n)` returns a random whole number from 0 to n-1 (crypto on the server).
 * A draw with nobody in it has no winner.
 */
export function pickWinners(table: readonly Standing[], ticket: (n: number) => number): Omit<Winner, "prize">[] {
  const out: Omit<Winner, "prize">[] = [];
  for (const draw of [1, 2, 3] as const) {
    const group = table.filter((s) => s.draw === draw);
    const total = group.reduce((sum, s) => sum + s.points, 0);
    if (!total) continue;
    let left = ticket(total);
    const won = group.find((s) => (left -= s.points) < 0)!;
    out.push({ draw, playerId: won.playerId, place: won.place, points: won.points });
  }
  return out;
}

/** The prize each draw starts with; an admin can change it (no membership, already has a T-shirt). */
export const defaultPrize = (draw: DrawNo, hasShirt: boolean): Prize =>
  draw === 1 ? "membership" : draw === 2 ? (hasShirt ? "replacement" : "shirt") : "drinks";
