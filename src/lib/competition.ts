// Prize Store (PLAN.md §11b): monthly/yearly points and prize availability. Pure: no clock, database or randomness.

import { dayOfMonth, monthOf, monthStart, nextMonth } from "./dates";
import { type ClubRules, compareMatches, type HistoryPoint, type RatedMatch, type ReplayResult } from "./rating/replay";

/** Number settings: the allowed range of each (the database checks the same bounds) and its default. */
export const COMPETITION_NUMBERS = {
  match_points: { min: 0, max: 20, def: 2 },
  win_points: { min: 0, max: 20, def: 1 },
  first_opponent_points: { min: 0, max: 20, def: 2 },
  first_ever_points: { min: 0, max: 20, def: 2 },
  week_opponent_points: { min: 0, max: 20, def: 1 },
  week_points: { min: 0, max: 20, def: 2 },
  upset_points: { min: 0, max: 20, def: 2 },
  upset_win_points: { min: 0, max: 20, def: 1 },
  upset_gap: { min: 1, max: 1000, def: 50 },
  weekly_limit: { min: 1, max: 50, def: 3 },
  opponent_limit: { min: 1, max: 50, def: 2 },
  monthly_budget_ils: { min: 0, max: 100000, def: 300 },
} as const;

export type CompetitionNumber = keyof typeof COMPETITION_NUMBERS;
export const COMPETITION_NUMBER_KEYS = Object.keys(COMPETITION_NUMBERS) as CompetitionNumber[];

/** What scoring and prizes need. */
export type CompetitionRules = Record<CompetitionNumber, number>;

export interface CompetitionConfig extends CompetitionRules {
  /** Off: only admins see the competition. */
  visible: boolean;
  /** 'YYYY-MM' */
  first_month: string;
  /** Club staff: don't compete, but matches against them count. */
  excluded_players: string[];
  /** What one point is worth in shekels: sets every prize's price in points. */
  ils_per_point: number;
  /**
   * Months whose scoring values are fixed ('YYYY-MM' → values), filled in by the database: when a value changes,
   * finished months and the current one keep the old values. Use rulesFor() for anything about one month.
   */
  month_rules: MonthRules;
}

export type MonthRules = Record<string, Partial<CompetitionRules>>;

/** The scoring values of one month: the ones kept for it, else the newest ones. */
export const rulesFor = (month: string, config: CompetitionRules & { month_rules?: MonthRules }): CompetitionRules => ({
  ...config,
  ...config.month_rules?.[month],
});

/** The month whose rules count now: the current one, or the first one while the prizes haven't started. */
export const activeMonth = (today: string, config: Pick<CompetitionConfig, "first_month">) =>
  monthOf(today) < config.first_month ? config.first_month : monthOf(today);

export const DEFAULT_COMPETITION_RULES = Object.fromEntries(
  COMPETITION_NUMBER_KEYS.map((k) => [k, COMPETITION_NUMBERS[k].def]),
) as CompetitionRules;

export type PartKind = "match" | "win" | "first" | "everFirst" | "weekFirst" | "upset" | "upsetWin";
/** Why a match gave no match points: the weekly limit, or the weekly limit against one opponent. */
export type SkipReason = "week" | "opponent";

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

export const weekOfMonth = (day: string) => Math.min(3, Math.floor((dayOfMonth(day) - 1) / 7));

/** The part of a ReplayResult that scoring needs. */
export interface ScoringRatings {
  rules: Pick<ClubRules, "provisionalMatches">;
  players: Record<string, { history: Pick<HistoryPoint, "playedOn" | "ratedCount" | "ratingAfter">[] } | undefined>;
}

/** Everyone's points in `month`, from the matches that count for the ratings. */
export function scoreMonth(
  month: string,
  matches: readonly RatedMatch[],
  result: ScoringRatings,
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
  const upsetWins: Record<string, Set<string>> = {};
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
    // For playing someone rated well above, win or lose, and more for beating them: each once a month per
    // opponent, also over the limits. A loss doesn't use up the points for a later win.
    const mine = ratingAtStart(me);
    const theirs = ratingAtStart(opp);
    if (mine !== null && theirs !== null && theirs - mine >= rules.upset_gap) {
      const once = (given: Record<string, Set<string>>, kind: PartKind, points: number) => {
        const opps = (given[me] ??= new Set());
        if (!opps.has(opp)) parts.push({ kind, points });
        opps.add(opp);
      };
      once(upsets, "upset", rules.upset_points);
      if (won) once(upsetWins, "upsetWin", rules.upset_win_points);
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

/** When two players last met, as far as points are concerned. */
export type LastMet = "never" | "beforeThisMonth" | "thisMonth" | "thisWeek";

export interface NextMatchPoints {
  opponentId: string;
  lastMet: LastMet;
  /** What the match gives in any case, and what a win adds. Without the week's own points. */
  parts: ScoredMatch["parts"];
  winParts: ScoredMatch["parts"];
  /** Total for a loss and for a win. */
  loss: number;
  win: number;
}

/**
 * What `me`'s next match, played on `day`, would give against each opponent. Scored with scoreMonth, as if the match had
 * been played, so it follows every rule and limit. `weekBonus`: also given, for the first match of the week.
 */
export function nextMatchPoints(
  me: string,
  opponentIds: readonly string[],
  day: string,
  matches: readonly RatedMatch[],
  result: ScoringRatings,
  rules: CompetitionRules,
): { weekBonus: number; opponents: NextMatchPoints[] } {
  const month = monthOf(day);
  // My points depend only on my own matches.
  const mine = matches.filter((m) => m.playerA === me || m.playerB === me);
  const week = weekOfMonth(day);
  const playedThisWeek = mine.some((m) => monthOf(m.playedOn) === month && weekOfMonth(m.playedOn) === week);
  const opponents = opponentIds.map((opp): NextMatchPoints => {
    const met = mine.filter((m) => m.playerA === opp || m.playerB === opp);
    const inMonth = met.filter((m) => monthOf(m.playedOn) === month);
    const next: RatedMatch = { id: "next", playerA: me, playerB: opp, setsA: 1, setsB: 0, playedOn: day, createdAt: "9999" };
    const scored = scoreMonth(month, [...mine, next], result, rules)[me].weeks.flatMap((w) => w.matches).find((m) => m.matchId === "next")!;
    const forWin = (kind: PartKind) => kind === "win" || kind === "upsetWin";
    const winParts = scored.parts.filter((p) => forWin(p.kind));
    return {
      opponentId: opp,
      lastMet: !met.length ? "never" : !inMonth.length ? "beforeThisMonth" : inMonth.some((m) => weekOfMonth(m.playedOn) === week) ? "thisWeek" : "thisMonth",
      parts: scored.parts.filter((p) => !forWin(p.kind)),
      winParts,
      win: scored.points,
      loss: scored.points - winParts.reduce((sum, p) => sum + p.points, 0),
    };
  });
  return { weekBonus: playedThisWeek ? 0 : rules.week_points, opponents };
}

// ------------------------------------------------------------------ Prize Store (points that never expire + monthly budget)

/** Points added up over several months: a year (the leaderboard) or everything since the first month (the balance). */
export interface TotalScore {
  playerId: string;
  points: number;
  /** Different opponents in those months (the tie-breaker). */
  opponents: number;
  wins: number;
  months: Record<string, Score>;
}

export interface YearlyStanding extends TotalScore {
  place: number;
}

/** Everyone's points in `year` from `max(firstMonth, YYYY-01)` through `min(upToMonth, YYYY-12)`. */
export function scoreYear(
  year: number,
  upToMonth: string,
  firstMonth: string,
  matches: readonly RatedMatch[],
  result: ReplayResult,
  config: CompetitionRules & { month_rules?: MonthRules },
): Record<string, TotalScore> {
  const jan = `${year}-01`;
  const dec = `${year}-12`;
  return scoreMonths(firstMonth > jan ? firstMonth : jan, upToMonth < dec ? upToMonth : dec, matches, result, config);
}

/** Everyone's points from `startMonth` through `endMonth`, across years. */
export function scoreMonths(
  startMonth: string,
  endMonth: string,
  matches: readonly RatedMatch[],
  result: ReplayResult,
  config: CompetitionRules & { month_rules?: MonthRules },
): Record<string, TotalScore> {
  if (startMonth > endMonth) return {};

  const out: Record<string, TotalScore> = {};
  const oppSets: Record<string, Set<string>> = {};

  for (let m = startMonth; m <= endMonth; m = nextMonth(m)) {
    const monthly = scoreMonth(m, matches, result, rulesFor(m, config));
    for (const [playerId, s] of Object.entries(monthly)) {
      const y = (out[playerId] ??= { playerId, points: 0, opponents: 0, wins: 0, months: {} });
      const opps = (oppSets[playerId] ??= new Set());
      y.points += s.points;
      y.wins += s.wins;
      y.months[m] = s;
      for (const w of s.weeks) {
        for (const match of w.matches) opps.add(match.opponentId);
      }
      y.opponents = opps.size;
    }
  }
  return out;
}

/**
 * A player's points that can be spent now. Points that depend on a match that can still be disputed wait
 * until it can't. Never more than the player's points with every match counted.
 */
export function spendablePoints(
  playerId: string,
  all: Record<string, TotalScore>,
  settled: Record<string, TotalScore>,
): number {
  return Math.min(all[playerId]?.points ?? 0, settled[playerId]?.points ?? 0);
}

/** Yearly leaderboard, excluding staff and players with 0 points. */
export function yearlyStandings(
  scores: Record<string, TotalScore>,
  eligible: ReadonlyMap<string, string>,
): YearlyStanding[] {
  return Object.values(scores)
    .filter((s) => eligible.has(s.playerId) && s.points > 0)
    .sort(
      (x, y) =>
        y.points - x.points ||
        y.opponents - x.opponents ||
        y.wins - x.wins ||
        eligible.get(x.playerId)!.localeCompare(eligible.get(y.playerId)!),
    )
    .map((s, i) => ({ ...s, place: i + 1 }));
}

/** What one point is worth in shekels: the allowed range (the database checks the same bounds) and the default. */
export const ILS_PER_POINT = { min: 0.01, max: 10, def: 0.2 } as const;

/** Whole agorot only. Rounded, because 0.29 * 100 isn't exactly 29. */
export const isIlsPerPoint = (n: number): boolean =>
  Number.isFinite(n) && n >= ILS_PER_POINT.min && n <= ILS_PER_POINT.max && Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;

/** A prize's price in points. The database sets prizes.points_cost the same way; this is for the admin form's preview. */
export const pointsFor = (costIls: number, ilsPerPoint: number): number =>
  Math.max(1, Math.round((costIls * 100) / Math.round(ilsPerPoint * 100)));

export interface PrizeItem {
  id: string;
  nameEn: string;
  nameHe: string;
  descriptionEn: string;
  descriptionHe: string;
  costIls: number;
  pointsCost: number;
  monthlyLimit: number | null;
  perUserMonthLimit: number | null;
  perUserYearLimit: number | null;
  perUserLifetimeLimit: number | null;
  pausedMonth: string | null;
  archived: boolean;
  sortOrder: number;
  imagePath: string | null;
  imageVersion: number;
  imageUrl: string | null;
}

export type PrizeRedemptionStatus = "pending" | "delivered" | "cancelled";

export interface PrizeRedemption {
  id: string;
  prizeId: string;
  playerId: string;
  month: string;
  year: number;
  pointsCost: number;
  costIls: number;
  prizeNameEn: string;
  prizeNameHe: string;
  status: PrizeRedemptionStatus;
  redeemedAt: string;
  handledBy: string | null;
  handledAt: string | null;
}

export type PrizeBlockReason =
  | "paused"
  | "lifetime_limit"
  | "year_limit"
  | "month_limit"
  | "out_of_stock"
  | "insufficient_points"
  | "staff"
  | "logged_out";

export interface PrizeEvaluation {
  available: boolean;
  reason: PrizeBlockReason | null;
  remainingStock: number | null;
  pointsNeeded: number;
}

/** What a player's browser gets about a prize: nothing about its cost to the club or the budget. */
export interface StorePrize
  extends Pick<
    PrizeItem,
    "id" | "nameEn" | "nameHe" | "descriptionEn" | "descriptionHe" | "pointsCost" | "perUserMonthLimit" | "perUserYearLimit" | "perUserLifetimeLimit" | "imageUrl"
  > {
  ev: PrizeEvaluation;
}

/** Pure availability & progress check for a prize card in the store. */
export function evaluatePrize(
  prize: Pick<
    PrizeItem,
    "costIls" | "pointsCost" | "monthlyLimit" | "perUserMonthLimit" | "perUserYearLimit" | "perUserLifetimeLimit" | "pausedMonth" | "archived"
  >,
  ctx: {
    month: string;
    budgetRemaining: number;
    monthlyUsed: number;
    userMonthUsed: number;
    userYearUsed: number;
    userLifetimeUsed: number;
    balance: number;
    isStaff: boolean;
    loggedIn: boolean;
  },
): PrizeEvaluation {
  const remainingStock = prize.monthlyLimit !== null ? Math.max(0, prize.monthlyLimit - ctx.monthlyUsed) : null;
  const pointsNeeded = ctx.loggedIn && !ctx.isStaff ? Math.max(0, prize.pointsCost - ctx.balance) : prize.pointsCost;

  if (prize.archived || prize.pausedMonth === ctx.month) {
    return { available: false, reason: "paused", remainingStock, pointsNeeded };
  }
  if (ctx.loggedIn && prize.perUserLifetimeLimit !== null && ctx.userLifetimeUsed >= prize.perUserLifetimeLimit) {
    return { available: false, reason: "lifetime_limit", remainingStock, pointsNeeded };
  }
  if (ctx.loggedIn && prize.perUserYearLimit !== null && ctx.userYearUsed >= prize.perUserYearLimit) {
    return { available: false, reason: "year_limit", remainingStock, pointsNeeded };
  }
  if (ctx.loggedIn && prize.perUserMonthLimit !== null && ctx.userMonthUsed >= prize.perUserMonthLimit) {
    return { available: false, reason: "month_limit", remainingStock, pointsNeeded };
  }
  if (remainingStock !== null && remainingStock <= 0) {
    return { available: false, reason: "out_of_stock", remainingStock, pointsNeeded };
  }
  if (prize.costIls > ctx.budgetRemaining) {
    // Players are never told about the budget: for them the prize is sold out this month.
    return { available: false, reason: "out_of_stock", remainingStock: 0, pointsNeeded };
  }
  if (!ctx.loggedIn) {
    return { available: false, reason: "logged_out", remainingStock, pointsNeeded };
  }
  if (ctx.isStaff) {
    return { available: false, reason: "staff", remainingStock, pointsNeeded };
  }
  if (ctx.balance < prize.pointsCost) {
    return { available: false, reason: "insufficient_points", remainingStock, pointsNeeded };
  }
  return { available: true, reason: null, remainingStock, pointsNeeded: 0 };
}
