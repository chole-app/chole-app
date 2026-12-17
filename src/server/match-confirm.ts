import "server-only";
import { ActionError, requirePlayer } from "./auth";
import { db } from "./db";
import { notifyLater } from "./email";

// Shared by the match Server Actions and /api/matches/[id]/confirm (the Confirm button on a notification).

/** Loads a match and checks the caller's role in it. */
export async function loadForPlayer(id: string) {
  const me = await requirePlayer();
  const { data: m } = await db()
    .from("matches")
    .select("id, player_a_id, player_b_id, submitted_by, status, sets_a, sets_b")
    .eq("id", id)
    .maybeSingle();
  if (!m) throw new ActionError("not_found");
  const isPlayer = m.player_a_id === me.id || m.player_b_id === me.id;
  if (!isPlayer) throw new ActionError("not_allowed");
  const isSubmitter = m.submitted_by === me.id;
  return { me, m, isSubmitter, opponentId: m.player_a_id === me.id ? m.player_b_id : m.player_a_id };
}

/** Updates a pending match; exactly one row must change, or someone else got there first. */
export async function updatePending(id: string, patch: Record<string, unknown>) {
  const { data, error } = await db().from("matches").update(patch).eq("id", id).eq("status", "pending").select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) throw new ActionError("already_updated");
}

/**
 * The opponent confirms a pending match. Throws ActionError. The caller invalidates the 'ratings'
 * cache: updateTag in a Server Action, revalidateTag in a Route Handler.
 */
export async function confirmAsOpponent(id: string): Promise<void> {
  const { isSubmitter, opponentId } = await loadForPlayer(id);
  if (isSubmitter) throw new ActionError("not_allowed");
  await updatePending(id, { status: "confirmed", confirm_source: "opponent", confirmed_at: new Date().toISOString() });
  notifyLater([opponentId], (t) => ({ title: t.push.matchConfirmed, url: `/matches/${id}` }), { email: false });
}
