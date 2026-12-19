// Deterministic full-history replay (PLAN.md §3, §5).
//
// replay()  - clock-free: depends only on players + rated matches, so it can be cached ('ratings' tag).
// withNow() - cheap per-request step: idle-day RD growth to today, inactive flag, ladder sections/order.
// preview() - What-If deltas for a hypothetical match today.

import { daysBetween } from "../dates";
import {
  applyIdleDays,
  type Glicko,
  initialGlicko,
  toRating,
  toRd,
  update,
} from "./glicko2";

/** Default rated matches before a player is ranked; the club's value is in club_settings (admin). */
export const PROVISIONAL_MATCHES = 3;
/** Default days without a match before a player moves to Inactive; the club's value is in club_settings. */
export const INACTIVE_AFTER_DAYS = 60;

/** Club rules the admins can change (club_settings). */
export interface ClubRules {
  provisionalMatches: number;
  inactiveAfterDays: number;
}

export const DEFAULT_RULES: ClubRules = { provisionalMatches: PROVISIONAL_MATCHES, inactiveAfterDays: INACTIVE_AFTER_DAYS };

export interface ReplayPlayer {
  id: string;
  name: string; // display_name, used for deterministic tie-breaks
  status: "active" | "deactivated";
}

export interface RatedMatch {
  id: string;
  playerA: string;
  playerB: string;
  setsA: number;
  setsB: number;
  playedOn: string; // 'YYYY-MM-DD'
  createdAt: string; // ISO timestamp; tie-break within a day
}

export interface HistoryPoint {
  matchId: string;
  playedOn: string;
  opponentId: string;
  won: boolean;
  ratingBefore: number;
  ratingAfter: number;
  rdAfter: number;
  /** Rated matches played so far, including this one. */
  ratedCount: number;
}

export interface PlayerState {
  id: string;
  glicko: Glicko;
  lastPlayed: string | null;
  rated: number;
  wins: number;
  losses: number;
  gamesWon: number;
  gamesLost: number;
  /** Highest rating once established (from the provisionalMatches-th rated match on); null before that. */
  peak: number | null;
  /** Current run: +n consecutive wins, -n consecutive losses, 0 if no matches. */
  streak: number;
  history: HistoryPoint[];
}

export interface MatchDelta {
  aBefore: number;
  aAfter: number;
  bBefore: number;
  bAfter: number;
}

export interface ReplayResult {
  players: Record<string, PlayerState>;
  deltas: Record<string, MatchDelta>;
  /** Club settings this replay was made with (they also drive withNow's sections). */
  rules: ClubRules;
}

const newState = (id: string): PlayerState => ({
  id,
  glicko: initialGlicko(),
  lastPlayed: null,
  rated: 0,
  wins: 0,
  losses: 0,
  gamesWon: 0,
  gamesLost: 0,
  peak: null,
  streak: 0,
  history: [],
});

export const compareMatches = (x: RatedMatch, y: RatedMatch) =>
  x.playedOn.localeCompare(y.playedOn) ||
  x.createdAt.localeCompare(y.createdAt) ||
  x.id.localeCompare(y.id);

/**
 * Replays every rated match in (played_on, created_at, id) order.
 * Callers pass only matches that count: confirmed (and overdue pending, via withNow).
 * Deactivated players stay in: deactivating someone never changes anyone else's history.
 */
export function replay(
  playerIds: readonly string[],
  matches: readonly RatedMatch[],
  rules: Partial<ClubRules> = {},
): ReplayResult {
  const r: ClubRules = { ...DEFAULT_RULES, ...rules };
  const { provisionalMatches } = r;
  const players: Record<string, PlayerState> = {};
  for (const id of playerIds) players[id] = newState(id);
  const deltas: Record<string, MatchDelta> = {};

  for (const m of [...matches].sort(compareMatches)) {
    const A = players[m.playerA];
    const B = players[m.playerB];
    if (!A || !B) throw new Error(`replay: match ${m.id} references an unknown player`);

    const ga = A.lastPlayed ? applyIdleDays(A.glicko, daysBetween(A.lastPlayed, m.playedOn)) : A.glicko;
    const gb = B.lastPlayed ? applyIdleDays(B.glicko, daysBetween(B.lastPlayed, m.playedOn)) : B.glicko;
    const aWon = m.setsA > m.setsB;
    const na = update(ga, gb, aWon ? 1 : 0);
    const nb = update(gb, ga, aWon ? 0 : 1);

    deltas[m.id] = {
      aBefore: toRating(ga),
      aAfter: toRating(na),
      bBefore: toRating(gb),
      bAfter: toRating(nb),
    };
    record(A, ga, na, m, B.id, aWon, m.setsA, m.setsB, provisionalMatches);
    record(B, gb, nb, m, A.id, !aWon, m.setsB, m.setsA, provisionalMatches);
  }
  return { players, deltas, rules: r };
}

function record(
  s: PlayerState,
  before: Glicko,
  after: Glicko,
  m: RatedMatch,
  opponentId: string,
  won: boolean,
  gamesFor: number,
  gamesAgainst: number,
  provisionalMatches: number,
) {
  s.glicko = after;
  s.lastPlayed = m.playedOn;
  s.rated += 1;
  if (won) s.wins += 1;
  else s.losses += 1;
  s.gamesWon += gamesFor;
  s.gamesLost += gamesAgainst;
  s.streak = won ? Math.max(s.streak, 0) + 1 : Math.min(s.streak, 0) - 1;
  const ratingAfter = toRating(after);
  if (s.rated >= provisionalMatches) s.peak = Math.max(s.peak ?? -Infinity, ratingAfter);
  s.history.push({
    matchId: m.id,
    playedOn: m.playedOn,
    opponentId,
    won,
    ratingBefore: toRating(before),
    ratingAfter,
    rdAfter: toRd(after),
    ratedCount: s.rated,
  });
}

// ------------------------------------------------------------------ now-dependent view

export type LadderSection = "established" | "provisional" | "inactive" | "unplayed";

export interface LadderEntry {
  id: string;
  name: string;
  rating: number;
  /** RD grown to today. */
  rd: number;
  rated: number;
  wins: number;
  losses: number;
  streak: number;
  peak: number | null;
  lastPlayed: string | null;
  /** Rating change in the player's most recent match. */
  lastDelta: number | null;
  section: LadderSection;
  /** 1-based rank within the established section; null elsewhere. */
  rank: number | null;
}

/** Rating state as of `today` (RD grown by idle days). */
export function glickoAsOf(s: PlayerState, today: string): Glicko {
  return s.lastPlayed ? applyIdleDays(s.glicko, daysBetween(s.lastPlayed, today)) : s.glicko;
}

export function sectionOf(s: PlayerState, today: string, rules: ClubRules = DEFAULT_RULES): LadderSection {
  if (s.rated === 0) return "unplayed";
  if (s.lastPlayed && daysBetween(s.lastPlayed, today) > rules.inactiveAfterDays) return "inactive";
  return s.rated < rules.provisionalMatches ? "provisional" : "established";
}

const SECTION_ORDER: LadderSection[] = ["established", "provisional", "inactive", "unplayed"];

/**
 * Ladder as of `today`. Deactivated players are left out of the display (but stay in the replay).
 * Order within a section: unrounded rating DESC, rated matches DESC, name ASC.
 */
export function withNow(
  result: ReplayResult,
  players: readonly ReplayPlayer[],
  today: string,
): LadderEntry[] {
  const entries: LadderEntry[] = [];
  for (const p of players) {
    if (p.status !== "active") continue;
    const s = result.players[p.id];
    if (!s) continue;
    const last = s.history.at(-1);
    entries.push({
      id: p.id,
      name: p.name,
      rating: toRating(s.glicko),
      rd: toRd(glickoAsOf(s, today)),
      rated: s.rated,
      wins: s.wins,
      losses: s.losses,
      streak: s.streak,
      peak: s.peak,
      lastPlayed: s.lastPlayed,
      lastDelta: last ? last.ratingAfter - last.ratingBefore : null,
      section: sectionOf(s, today, result.rules),
      rank: null,
    });
  }
  entries.sort(
    (x, y) =>
      SECTION_ORDER.indexOf(x.section) - SECTION_ORDER.indexOf(y.section) ||
      y.rating - x.rating ||
      y.rated - x.rated ||
      x.name.localeCompare(y.name),
  );
  let rank = 0;
  for (const e of entries) if (e.section === "established") e.rank = ++rank;
  return entries;
}

export interface Preview {
  win: { self: number; opponent: number };
  loss: { self: number; opponent: number };
}

/** What-If: rating deltas for `selfId` vs `opponentId` if they played today. */
export function preview(result: ReplayResult, selfId: string, opponentId: string, today: string): Preview {
  const s = result.players[selfId];
  const o = result.players[opponentId];
  if (!s || !o) throw new Error("preview: unknown player");
  const gs = glickoAsOf(s, today);
  const go = glickoAsOf(o, today);
  const r = (g: Glicko) => toRating(g);
  const sWin = update(gs, go, 1);
  const oLose = update(go, gs, 0);
  const sLose = update(gs, go, 0);
  const oWin = update(go, gs, 1);
  return {
    win: { self: r(sWin) - r(gs), opponent: r(oLose) - r(go) },
    loss: { self: r(sLose) - r(gs), opponent: r(oWin) - r(go) },
  };
}

/** Matches that count right now: confirmed, plus pending ones whose 24 h window has passed. */
export function countsNow(
  m: { status: string; autoConfirmAt: string | null },
  now: Date,
): boolean {
  if (m.status === "confirmed") return true;
  return m.status === "pending" && m.autoConfirmAt !== null && new Date(m.autoConfirmAt) <= now;
}

