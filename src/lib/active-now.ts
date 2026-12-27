import { clubToday } from "./dates";

/** A match puts both players at the club for this long after it was logged. */
export const ACTIVE_MS = 60 * 60 * 1000;
/** "I'm here" lasts this long, or until "I left". */
export const CHECK_IN_MS = 2 * 60 * 60 * 1000;

export interface RecentMatch {
  a: string;
  b: string;
  submittedBy: string | null;
  createdAt: string;
  playedOn: string;
}

export interface CheckIn {
  playerId: string;
  checkedInAt: string;
  until: string;
  leftAt: string | null;
}

export interface Presence {
  /** When they were last known to be there, and until when they are shown (ms since 1970). */
  since: number;
  until: number;
}

/**
 * Who is at the club now: checked in, or in a match logged in the last hour. A match logged for an earlier day
 * doesn't count: it says nothing about where they are now. After "I left", only a match the player logs
 * themselves brings them back within the hour: an opponent may well log one after they have gone.
 */
export function presentPlayers(matches: readonly RecentMatch[], checkIns: readonly CheckIn[], now: number = Date.now()): Record<string, Presence> {
  const out: Record<string, Presence> = {};
  const add = (id: string, since: number, until: number) => {
    if (until <= now) return;
    const p = out[id];
    out[id] = { since: Math.max(p?.since ?? 0, since), until: Math.max(p?.until ?? 0, until) };
  };
  const left = new Map<string, number>();
  for (const c of checkIns) {
    if (c.leftAt) left.set(c.playerId, Date.parse(c.leftAt));
    else add(c.playerId, Date.parse(c.checkedInAt), Math.min(Date.parse(c.until), now + CHECK_IN_MS));
  }
  for (const m of matches) {
    const logged = Date.parse(m.createdAt);
    if (m.playedOn !== clubToday(new Date(logged))) continue;
    for (const id of [m.a, m.b]) {
      const gone = left.get(id);
      if (gone !== undefined && logged < (m.submittedBy === id ? gone : gone + ACTIVE_MS)) continue;
      add(id, logged, Math.min(logged, now) + ACTIVE_MS);
    }
  }
  return out;
}

/** A player at the club, as sent to the app. `left`: ms they stay listed, whatever the device's clock says. */
export interface PresentPlayer {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
  until: string;
  left: number;
}
