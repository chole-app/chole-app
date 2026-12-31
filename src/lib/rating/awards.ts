// Monthly highlights & badges (PLAN.md §11), computed from replay history. Months are Asia/Jerusalem
// calendar months; `playedOn` dates are already club-local.

import { monthOf } from "../dates";
import { type ReplayPlayer, type ReplayResult } from "./replay";

export const MOST_IMPROVED_MIN_MATCHES = 3;
export const GIANT_KILLER_MIN_GAP = 100;
export const HOT_STREAK_MIN = 3;

export type AwardKind = "mostImproved" | "mostActive" | "giantKiller";

export interface Award {
  kind: AwardKind;
  month: string; // 'YYYY-MM'
  playerId: string;
  /** Rating gain (mostImproved), match count (mostActive) or rating gap beaten (giantKiller). */
  value: number;
  matchId?: string; // giantKiller
}

/** null = no qualifier yet ("In progress"). */
export type MonthHighlights = Record<AwardKind, Award | null>;

interface Row {
  id: string;
  name: string;
  matches: number;
  wins: number;
  delta: number;
  ratedBeforeMonth: number;
}

/**
 * Highlights for `month`. With `excludeDeactivated`, deactivated players are left out — used for
 * current-month cards; past badges keep them as history. Club staff are always left out: the next in line gets it.
 */
export function monthHighlights(
  result: ReplayResult,
  players: readonly ReplayPlayer[],
  month: string,
  { excludeDeactivated }: { excludeDeactivated: boolean },
): MonthHighlights {
  const rows: Row[] = [];
  let giant: (Award & { playedOn: string; name: string }) | null = null;

  for (const p of players) {
    if (p.staff) continue;
    if (excludeDeactivated && p.status !== "active") continue;
    const s = result.players[p.id];
    if (!s) continue;
    const inMonth = s.history.filter((h) => monthOf(h.playedOn) === month);
    if (inMonth.length === 0) continue;
    const first = inMonth[0];
    const last = inMonth[inMonth.length - 1];
    rows.push({
      id: p.id,
      name: p.name,
      matches: inMonth.length,
      wins: inMonth.filter((h) => h.won).length,
      delta: last.ratingAfter - first.ratingBefore,
      ratedBeforeMonth: first.ratedCount - 1,
    });

    for (const h of inMonth) {
      if (!h.won) continue;
      const opp = result.players[h.opponentId]?.history.find((x) => x.matchId === h.matchId);
      if (!opp) continue;
      const gap = opp.ratingBefore - h.ratingBefore;
      if (gap < GIANT_KILLER_MIN_GAP) continue;
      // Ties: gap DESC, then most recent, then name.
      if (
        !giant ||
        gap > giant.value ||
        (gap === giant.value &&
          (h.playedOn > giant.playedOn || (h.playedOn === giant.playedOn && p.name < giant.name)))
      ) {
        giant = { kind: "giantKiller", month, playerId: p.id, value: gap, matchId: h.matchId, playedOn: h.playedOn, name: p.name };
      }
    }
  }

  const improved = rows
    .filter(
      (r) =>
        r.ratedBeforeMonth >= result.rules.provisionalMatches &&
        r.matches >= MOST_IMPROVED_MIN_MATCHES &&
        r.delta > 0,
    )
    .sort((a, b) => b.delta - a.delta || b.matches - a.matches || a.name.localeCompare(b.name))[0];

  const active = rows
    .filter((r) => r.matches >= 1)
    .sort((a, b) => b.matches - a.matches || b.wins - a.wins || a.name.localeCompare(b.name))[0];

  return {
    mostImproved: improved ? { kind: "mostImproved", month, playerId: improved.id, value: improved.delta } : null,
    mostActive: active ? { kind: "mostActive", month, playerId: active.id, value: active.matches } : null,
    giantKiller: giant
      ? { kind: "giantKiller", month, playerId: giant.playerId, value: giant.value, matchId: giant.matchId }
      : null,
  };
}

/** All awards for completed months before `currentMonth`, i.e. the badges shown on profiles. */
export function pastAwards(
  result: ReplayResult,
  players: readonly ReplayPlayer[],
  currentMonth: string,
): Award[] {
  const months = new Set<string>();
  for (const s of Object.values(result.players)) for (const h of s.history) months.add(monthOf(h.playedOn));
  const out: Award[] = [];
  for (const month of [...months].sort()) {
    if (month >= currentMonth) continue;
    const hl = monthHighlights(result, players, month, { excludeDeactivated: false });
    for (const a of Object.values(hl)) if (a) out.push(a);
  }
  return out;
}

export const isHotStreak = (streak: number) => streak >= HOT_STREAK_MIN;
