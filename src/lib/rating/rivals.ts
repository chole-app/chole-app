// Rivalries on a profile: the opponent you lose to most, the one you beat most, and the one you play most.

import type { PlayerState } from "./replay";

export const RIVAL_MIN = 2;
export const MOST_PLAYED_MIN = 3;

export interface Rival {
  opponentId: string;
  wins: number;
  losses: number;
}

export interface Rivals {
  /** Most net losses against (losses > wins, at least 2 losses). */
  nemesis: Rival | null;
  /** Most net wins against (wins > losses, at least 2 wins). */
  favorite: Rival | null;
  /** Most matches (at least 3), only when that's not already the nemesis or favorite. */
  mostPlayed: Rival | null;
}

export function rivals(s: PlayerState | undefined): Rivals {
  const by = new Map<string, Rival & { last: number }>();
  (s?.history ?? []).forEach((h, i) => {
    const r = by.get(h.opponentId) ?? { opponentId: h.opponentId, wins: 0, losses: 0, last: 0 };
    if (h.won) r.wins++;
    else r.losses++;
    r.last = i; // history is in play order: a higher index is more recent
    by.set(h.opponentId, r);
  });
  const all = [...by.values()];
  const pick = (
    keep: (r: Rival) => boolean,
    score: (r: Rival) => number,
    count: (r: Rival) => number,
  ) =>
    all
      .filter(keep)
      .sort((x, y) => score(y) - score(x) || count(y) - count(x) || y.last - x.last)
      .map(({ opponentId, wins, losses }) => ({ opponentId, wins, losses }))[0] ?? null;

  const nemesis = pick((r) => r.losses > r.wins && r.losses >= RIVAL_MIN, (r) => r.losses - r.wins, (r) => r.losses);
  const favorite = pick((r) => r.wins > r.losses && r.wins >= RIVAL_MIN, (r) => r.wins - r.losses, (r) => r.wins);
  const most = pick((r) => r.wins + r.losses >= MOST_PLAYED_MIN, (r) => r.wins + r.losses, () => 0);
  const mostPlayed =
    most && most.opponentId !== nemesis?.opponentId && most.opponentId !== favorite?.opponentId ? most : null;
  return { nemesis, favorite, mostPlayed };
}
