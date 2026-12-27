import "server-only";
import { cache } from "react";
import { ACTIVE_MS, CHECK_IN_MS, presentPlayers, type PresentPlayer } from "@/lib/active-now";
import { db } from "./db";
import { PLAYER_COLUMNS, toPublicPlayer } from "./queries";

/** Who is at the club now, latest first. Only for logged-in players: callers check that (getMe). */
export const getPresent = cache(async (): Promise<PresentPlayer[]> => {
  const now = Date.now();
  const hourAgo = new Date(now - ACTIVE_MS).toISOString();
  const [m, c] = await Promise.all([
    db()
      .from("matches")
      .select("player_a_id, player_b_id, submitted_by, created_at, played_on")
      .in("status", ["pending", "confirmed"])
      .gte("created_at", hourAgo),
    // Still here, or left recently enough to hide a match (see presentPlayers: up to an hour before a match
    // that is itself up to an hour old).
    db()
      .from("check_ins")
      .select("player_id, checked_in_at, until, left_at")
      .gte("until", new Date(now - 2 * ACTIVE_MS).toISOString()),
  ]);
  if (m.error) throw new Error(`presence: ${m.error.message}`);
  if (c.error) throw new Error(`presence: ${c.error.message}`);
  const present = presentPlayers(
    m.data.map((r) => ({ a: r.player_a_id, b: r.player_b_id, submittedBy: r.submitted_by, createdAt: r.created_at, playedOn: r.played_on })),
    c.data.map((r) => ({ playerId: r.player_id, checkedInAt: r.checked_in_at, until: r.until, leftAt: r.left_at })),
    now,
  );
  const ids = Object.keys(present);
  if (ids.length === 0) return [];
  const { data, error } = await db().from("players").select(PLAYER_COLUMNS).in("id", ids).eq("status", "active");
  if (error) throw new Error(`presence: ${error.message}`);
  return data
    .map(toPublicPlayer)
    .sort((x, y) => present[y.id].since - present[x.id].since || x.id.localeCompare(y.id))
    .map((p) => ({
      id: p.id,
      displayName: p.displayName,
      displayNameHe: p.displayNameHe,
      avatarUrl: p.avatarUrl,
      until: new Date(present[p.id].until).toISOString(),
      left: present[p.id].until - now,
    }));
});

/** For pages: a failure here must never take the ladder down with it. */
export const getPresentOrNone = () =>
  getPresent().catch((e): PresentPlayer[] => {
    console.error(e);
    return [];
  });

/** "I'm here" / "I left". */
export async function setPresence(playerId: string, here: boolean): Promise<void> {
  const now = Date.now();
  const at = new Date(now).toISOString();
  const { error } = await db()
    .from("check_ins")
    .upsert(
      here
        ? { player_id: playerId, checked_in_at: at, until: new Date(now + CHECK_IN_MS).toISOString(), left_at: null }
        : { player_id: playerId, until: at, left_at: at },
    );
  if (error) throw new Error(`check_ins: ${error.message}`);
}

/** Daily: no record is kept of who was at the club. */
export async function deleteOldCheckIns(): Promise<void> {
  const { error } = await db().from("check_ins").delete().lt("until", new Date(Date.now() - CHECK_IN_MS).toISOString());
  if (error) console.error("deleteOldCheckIns", error.message);
}
