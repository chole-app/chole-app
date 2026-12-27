import { clubToday } from "./dates";

/** A player's photo has a green line around it for this long after a match of theirs was logged. */
export const ACTIVE_MS = 60 * 60 * 1000;

export interface RecentMatch {
  a: string;
  b: string;
  createdAt: string;
  playedOn: string;
}

/**
 * Who is probably at the club now: milliseconds each player stays "active", from matches logged in the last
 * hour. A match logged for an earlier day doesn't count: it says nothing about where they are now.
 */
export function activePlayers(matches: readonly RecentMatch[], now: number = Date.now()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of matches) {
    const logged = Date.parse(m.createdAt);
    const left = Math.min(ACTIVE_MS, logged + ACTIVE_MS - now);
    if (!(left > 0) || m.playedOn !== clubToday(new Date(logged))) continue;
    for (const id of [m.a, m.b]) out[id] = Math.max(out[id] ?? 0, left);
  }
  return out;
}
