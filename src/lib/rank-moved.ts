// "Your rank moved" card: compares the ladder a player saw last time (kept on their device) with now.

import { PROVISIONAL_MATCHES } from "./rating/replay";

export interface RankSnapshot {
  /** Rated matches. The card shows only when this went up. */
  rated: number;
  rating: number;
  /** Rank on the established ladder; null while provisional. */
  rank: number | null;
  /** Established ladder, best first (player ids). */
  order: string[];
  /** Rated matches needed to be ranked (club setting). Optional: older saved snapshots lack it. */
  provisionalMatches?: number;
}

export interface RankChange {
  /** New rated matches since last time. */
  matches: number;
  delta: number;
  rank: number | null;
  /** Just became established (first time on the ranked ladder). */
  newlyRanked: boolean;
  /** Players who were above and are now below, best first. */
  passed: string[];
  /** Matches left until ranked (0 once established). */
  toRanked: number;
}

/** null when there's nothing new to show (first visit, no new matches, or a match was voided). */
export function rankChange(me: string, prev: RankSnapshot | null, now: RankSnapshot): RankChange | null {
  if (!prev || now.rated <= prev.rated) return null;
  const before = prev.order.indexOf(me);
  const after = now.order.indexOf(me);
  const passed =
    before >= 0 && after >= 0
      ? prev.order.slice(0, before).filter((id) => {
          const i = now.order.indexOf(id);
          return i > after;
        })
      : [];
  return {
    matches: now.rated - prev.rated,
    delta: Math.round(now.rating) - Math.round(prev.rating),
    rank: now.rank,
    newlyRanked: prev.rank === null && now.rank !== null,
    passed,
    toRanked: Math.max(0, (now.provisionalMatches ?? PROVISIONAL_MATCHES) - now.rated),
  };
}
