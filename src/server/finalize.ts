import "server-only";
import { db } from "./db";
import { notify } from "./email";
import { notifyFollowers } from "./followers";

/**
 * Confirms every overdue pending match in ONE atomic UPDATE … RETURNING (PLAN.md §3). Only the rows this
 * call returns get a push, so overlapping callers (after() hooks, the daily cron) never double-notify.
 * Returns the number of matches finalized; callers invalidate the 'ratings' cache when it's > 0.
 */
export async function finalizeOverdue(now: Date = new Date()): Promise<number> {
  const { data, error } = await db()
    .from("matches")
    .update({ status: "confirmed", confirm_source: "auto_24h", confirmed_at: now.toISOString() })
    .eq("status", "pending")
    .lte("auto_confirm_at", now.toISOString())
    .select("id, player_a_id, player_b_id");
  if (error) throw new Error(`finalizeOverdue: ${error.message}`);
  for (const m of data ?? []) {
    await notify([m.player_a_id, m.player_b_id], (t) => ({ title: t.push.matchAutoConfirmed, url: `/matches/${m.id}` }), {
      email: false,
    });
  }
  await notifyFollowers((data ?? []).map((m) => m.id));
  return data?.length ?? 0;
}
