"use server";

import { refresh } from "next/cache";
import { ActionError, type ActionResult, requirePlayer, run } from "../auth";
import { db } from "../db";
import { checkUnfollowToken } from "../email";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Follow or unfollow a player. `reachable`: whether the player has any way to be told (push on a device, or
 * notification emails on), so the app can say so if not.
 */
export async function setFollow(playerId: string, on: boolean): Promise<ActionResult<{ reachable: boolean }>> {
  return run(async () => {
    const me = await requirePlayer();
    if (!UUID.test(playerId) || playerId === me.id) throw new ActionError("not_allowed");
    if (!on) {
      const { error } = await db().from("follows").delete().eq("follower_id", me.id).eq("followed_id", playerId);
      if (error) throw new Error(error.message);
      refresh();
      return { reachable: true };
    }
    const { data: target } = await db().from("players").select("status, merged_into").eq("id", playerId).maybeSingle();
    if (!target || target.merged_into || target.status !== "active") throw new ActionError("not_found");
    const { error } = await db()
      .from("follows")
      .upsert({ follower_id: me.id, followed_id: playerId }, { onConflict: "follower_id,followed_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    refresh();
    if (me.email && me.emailNotifications) return { reachable: true };
    const { count } = await db().from("push_subscriptions").select("id", { count: "exact", head: true }).eq("player_id", me.id);
    return { reachable: (count ?? 0) > 0 };
  });
}

/** The "Unfollow" link in an email: signed, so it needs no login. */
export async function unfollowByLink(followerId: string, followedId: string, token: string): Promise<{ ok: boolean }> {
  if (!UUID.test(followerId) || !UUID.test(followedId) || typeof token !== "string") return { ok: false };
  if (!checkUnfollowToken(followerId, followedId, token)) return { ok: false };
  const { error } = await db().from("follows").delete().eq("follower_id", followerId).eq("followed_id", followedId);
  return { ok: !error };
}
