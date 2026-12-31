import "server-only";
import { after } from "next/server";
import { disputeDeadline } from "@/lib/dispute";
import { ActionError, type Me, requirePlayer } from "./auth";
import { db } from "./db";
import { notify, notifyLater } from "./email";
import { notifyFollowers, notifyFollowersLater } from "./followers";

const UUID_RE = /^[0-9a-f-]{36}$/i;

// Shared by the match Server Actions and /api/matches/[id]/confirm (the Confirm button on a notification).

/** Loads a match and checks the caller's role in it. */
export async function loadForPlayer(id: string) {
  const me = await requirePlayer();
  const { data: m } = await db()
    .from("matches")
    .select("id, player_a_id, player_b_id, submitted_by, status, sets_a, sets_b, confirm_source, auto_confirm_at, confirmed_at, disputed_at")
    .eq("id", id)
    .maybeSingle();
  if (!m) throw new ActionError("not_found");
  const isPlayer = m.player_a_id === me.id || m.player_b_id === me.id;
  if (!isPlayer) throw new ActionError("not_allowed");
  const isSubmitter = m.submitted_by === me.id;
  return { me, m, isSubmitter, opponentId: m.player_a_id === me.id ? m.player_b_id : m.player_a_id };
}

/** Whether `playerId`, one of the match's two players, won it. */
const wonBy = (playerId: string, m: { player_a_id: string; sets_a: number; sets_b: number }) =>
  (m.player_a_id === playerId) === (m.sets_a > m.sets_b);

/** Updates a pending match; exactly one row must change, or someone else got there first. */
export async function updatePending(id: string, patch: Record<string, unknown>) {
  const { data, error } = await db()
    .from("matches")
    .update(patch)
    .eq("id", id)
    .eq("status", "pending")
    .gt("auto_confirm_at", new Date().toISOString())
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) throw new ActionError("already_updated");
}

/** The columns a dispute depends on. */
export interface DisputeRow {
  id: string;
  status: string;
  confirm_source: string | null;
  auto_confirm_at: string | null;
  confirmed_at: string | null;
  disputed_at: string | null;
}

/**
 * Disputes a match. While it waits for confirmation only the opponent can; once it counts, either player
 * can, for `hours` after it was confirmed. Returns whether the match counted in the ratings.
 */
export async function disputeAs(m: DisputeRow, isSubmitter: boolean, reason: string | null, hours: number): Promise<{ counted: boolean }> {
  const now = new Date();
  const patch = { status: "disputed", dispute_reason: reason, disputed_at: now.toISOString() };
  if (m.status === "pending" && m.auto_confirm_at && new Date(m.auto_confirm_at) > now) {
    if (isSubmitter) throw new ActionError("not_allowed");
    await updatePending(m.id, patch);
    return { counted: false };
  }
  if (m.status !== "pending" && m.status !== "confirmed") throw new ActionError("already_updated");
  const deadline = disputeDeadline(
    {
      status: m.status,
      confirmSource: m.confirm_source,
      autoConfirmAt: m.auto_confirm_at,
      confirmedAt: m.confirmed_at,
      disputedAt: m.disputed_at,
    },
    hours,
    now,
  );
  if (!deadline) throw new ActionError("dispute_closed");
  // An overdue pending match may be finalized between the read and this write: both states are fine.
  const { data, error } = await db()
    .from("matches")
    .update(patch)
    .eq("id", m.id)
    .in("status", ["pending", "confirmed"])
    .is("disputed_at", null)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) throw new ActionError("already_updated");
  return { counted: true };
}

/** Ensures neither player in a match was merged away into another profile. */
export async function assertPlayersUnmerged(ids: string[]): Promise<void> {
  const { data } = await db().from("players").select("id, merged_into").in("id", ids);
  const ok = (id: string) => data?.some((p) => p.id === id && !p.merged_into);
  if (!ids.every(ok)) throw new ActionError("not_allowed");
}

/** Cancelled matches are terminal and cannot be edited by an admin. */
export function assertAdminMatchEditable(status: string): void {
  if (status === "cancelled") throw new ActionError("not_allowed");
}

/**
 * The opponent confirms a pending match; `won` tells whether they won it. Throws ActionError.
 * The caller invalidates the 'ratings' cache: updateTag in a Server Action, revalidateTag in a Route Handler.
 */
export async function confirmAsOpponent(id: string): Promise<{ me: Me; won: boolean }> {
  const { me, m, isSubmitter, opponentId } = await loadForPlayer(id);
  if (isSubmitter) throw new ActionError("not_allowed");
  await updatePending(id, { status: "confirmed", confirm_source: "opponent", confirmed_at: new Date().toISOString() });
  notifyLater([opponentId], (t) => ({ title: t.push.matchConfirmed, url: `/matches/${id}` }), { email: false });
  notifyFollowersLater([id]);
  return { me, won: wonBy(me.id, m) };
}

/** Atomically confirms all eligible pending matches awaiting `playerId`. */
export async function confirmManyAsOpponentFor(
  playerId: string,
  ids: string[],
): Promise<{ confirmed: number; matches: { id: string; opponentId: string; won: boolean }[] }> {
  const unique = [...new Set(ids.filter((id) => UUID_RE.test(id)))];
  if (unique.length === 0) return { confirmed: 0, matches: [] };
  const now = new Date().toISOString();
  const { data, error } = await db()
    .from("matches")
    .update({ status: "confirmed", confirm_source: "opponent", confirmed_at: now })
    .in("id", unique)
    .eq("status", "pending")
    .gt("auto_confirm_at", now)
    .neq("submitted_by", playerId)
    .or(`player_a_id.eq.${playerId},player_b_id.eq.${playerId}`)
    .select("id, player_a_id, player_b_id, sets_a, sets_b");
  if (error) throw new Error(error.message);
  const matches = (data ?? []).map((m) => ({
    id: m.id as string,
    opponentId: (m.player_a_id === playerId ? m.player_b_id : m.player_a_id) as string,
    won: wonBy(playerId, m),
  }));
  return { confirmed: matches.length, matches };
}

/**
 * The opponent confirms multiple pending matches in one DB statement. Throws ActionError if none
 * could be confirmed; `won` tells whether the player won any of them. The caller invalidates the
 * 'ratings' cache once.
 */
export async function confirmManyAsOpponent(ids: string[]): Promise<{ confirmed: number; won: boolean }> {
  const me = await requirePlayer();
  const res = await confirmManyAsOpponentFor(me.id, ids);
  if (res.confirmed === 0) throw new ActionError("already_updated");
  after(async () => {
    await Promise.all(
      res.matches.map((m) =>
        notify([m.opponentId], (t) => ({ title: t.push.matchConfirmed, url: `/matches/${m.id}` }), { email: false }),
      ),
    );
    await notifyFollowers(res.matches.map((m) => m.id));
  });
  return { confirmed: res.confirmed, won: res.matches.some((m) => m.won) };
}
