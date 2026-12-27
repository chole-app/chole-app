import "server-only";
import { after } from "next/server";
import { type FollowRow, followNotices } from "@/lib/follow-notices";
import { replay } from "@/lib/rating/replay";
import { db } from "./db";
import { followFooter, notify } from "./email";
import { loadSnapshot, paginate, toRated } from "./queries";

/** The players someone follows (only ever shown to that player). */
export async function followedBy(playerId: string): Promise<string[]> {
  const { data, error } = await db().from("follows").select("followed_id").eq("follower_id", playerId).order("created_at");
  if (error) throw new Error(`follows: ${error.message}`);
  return (data ?? []).map((r) => r.followed_id as string);
}

/**
 * Tells followers how matches that were JUST confirmed ended. Call it once per match, only where a match
 * becomes confirmed for the first time: later edits, voids and restores stay quiet.
 * Push if the follower has a device with notifications on, otherwise email (their profile settings).
 */
export async function notifyFollowers(matchIds: string[]): Promise<void> {
  if (matchIds.length === 0) return;
  try {
    const { data: rows } = await db().from("matches").select("player_a_id, player_b_id").in("id", matchIds);
    const playerIds = [...new Set((rows ?? []).flatMap((m) => [m.player_a_id as string, m.player_b_id as string]))];
    if (playerIds.length === 0) return;
    const follows: FollowRow[] = (
      await paginate("follows", (from, to) =>
        db()
          .from("follows")
          .select("follower_id, followed_id")
          .in("followed_id", playerIds)
          .order("follower_id")
          .order("followed_id")
          .range(from, to),
      )
    ).map((f) => ({ followerId: f.follower_id, followedId: f.followed_id }));
    if (follows.length === 0) return;

    // Read fresh, not from the cached ladder: it must include the match that was just confirmed.
    const snap = await loadSnapshot();
    const byId = new Map(snap.players.map((p) => [p.id, p]));
    const result = replay(snap.players.map((p) => p.id), snap.matches.map(toRated), snap.rules);

    for (const id of matchIds) {
      const m = snap.matches.find((x) => x.id === id);
      const d = result.deltas[id];
      if (!m || !d) continue;
      for (const n of followNotices(m, follows)) {
        const about = byId.get(n.about);
        const opponent = byId.get(n.opponent);
        if (!about || !opponent) continue;
        const isA = m.a === n.about;
        const score = isA ? `${m.setsA}-${m.setsB}` : `${m.setsB}-${m.setsA}`;
        const change = Math.round(isA ? d.aAfter - d.aBefore : d.bAfter - d.bBefore);
        const signed = change > 0 ? `+${change}` : change < 0 ? `−${-change}` : "±0";
        const now = Math.round(result.players[n.about].history.at(-1)?.ratingAfter ?? (isA ? d.aAfter : d.bAfter));
        await notify(
          n.recipients,
          (t, name) => ({
            title: n.won ? t.push.followedWon(name(about), name(opponent)) : t.push.followedLost(name(about), name(opponent)),
            body: t.push.followedBody(score, name(about), signed, String(now)),
            url: `/matches/${m.id}`,
          }),
          { footer: followFooter(about) },
        );
      }
    }
  } catch (e) {
    // Never let this break confirming a match.
    console.error("notifyFollowers", e);
  }
}

/** notifyFollowers() after the response is sent, for Server Actions and Route Handlers. */
export function notifyFollowersLater(matchIds: string[]) {
  after(() => notifyFollowers(matchIds));
}
