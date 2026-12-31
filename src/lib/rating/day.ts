// One club day (game night): who played, how they did, and the day's awards. Used by /today and /tv/today.

import type { MatchDelta } from "./replay";

export interface DayMatch {
  id: string;
  a: string;
  b: string;
  setsA: number;
  setsB: number;
  /** Counts in the ratings (confirmed, or pending past its auto-confirm window). Others are still pending. */
  counted: boolean;
}

export interface DayRow {
  playerId: string;
  matches: number;
  wins: number;
  losses: number;
  /** Rating change from the day's counted matches; null if none counted yet. */
  delta: number | null;
  /** Matches still waiting for confirmation. */
  pending: number;
}

export interface DaySummary {
  rows: DayRow[];
  biggestGain: { playerId: string; value: number } | null;
  /** The win against the highest-rated opponent, by the rating gap before the match. */
  upset: { matchId: string; winnerId: string; loserId: string; gap: number } | null;
  mostMatches: { playerId: string; value: number } | null;
}

export const MOST_MATCHES_MIN = 2;

/**
 * Matches are the day's results (confirmed and pending; not cancelled, voided or disputed).
 * Club `staff` are in the table, but the awards go to the next in line.
 */
export function daySummary(
  matches: readonly DayMatch[],
  deltas: Record<string, MatchDelta>,
  staff: ReadonlySet<string> = new Set(),
): DaySummary {
  const rows = new Map<string, DayRow>();
  const row = (id: string) => {
    let r = rows.get(id);
    if (!r) rows.set(id, (r = { playerId: id, matches: 0, wins: 0, losses: 0, delta: null, pending: 0 }));
    return r;
  };
  let upset: DaySummary["upset"] = null;

  for (const m of matches) {
    const aWon = m.setsA > m.setsB;
    const d = m.counted ? deltas[m.id] : undefined;
    for (const [id, won, change] of [
      [m.a, aWon, d ? d.aAfter - d.aBefore : null],
      [m.b, !aWon, d ? d.bAfter - d.bBefore : null],
    ] as const) {
      const r = row(id);
      r.matches++;
      if (won) r.wins++;
      else r.losses++;
      if (change !== null) r.delta = (r.delta ?? 0) + change;
      else r.pending++;
    }
    if (d) {
      const [winnerBefore, loserBefore] = aWon ? [d.aBefore, d.bBefore] : [d.bBefore, d.aBefore];
      const gap = loserBefore - winnerBefore;
      if (!staff.has(aWon ? m.a : m.b) && Math.round(gap) > 0 && (!upset || gap > upset.gap)) {
        upset = { matchId: m.id, winnerId: aWon ? m.a : m.b, loserId: aWon ? m.b : m.a, gap };
      }
    }
  }

  const list = [...rows.values()].sort(
    (x, y) =>
      (y.delta ?? 0) - (x.delta ?? 0) ||
      y.wins - x.wins ||
      y.matches - x.matches ||
      x.playerId.localeCompare(y.playerId),
  );
  const gain = list.filter((r) => !staff.has(r.playerId) && r.delta !== null && Math.round(r.delta) > 0)[0];
  const most = [...list]
    .filter((r) => r.matches >= MOST_MATCHES_MIN && !staff.has(r.playerId))
    .sort((x, y) => y.matches - x.matches || y.wins - x.wins || x.playerId.localeCompare(y.playerId))[0];

  return {
    rows: list,
    biggestGain: gain ? { playerId: gain.playerId, value: gain.delta! } : null,
    upset,
    mostMatches: most ? { playerId: most.playerId, value: most.matches } : null,
  };
}
