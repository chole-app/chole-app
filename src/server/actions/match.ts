"use server";

import { updateTag } from "next/cache";
import { clubToday } from "@/lib/dates";
import { type GameScore, validateMatch } from "@/lib/validation/match";
import { ActionError, type ActionResult, requirePlayer, run } from "../auth";
import { db } from "../db";
import { notify } from "../email";
import { adminIds } from "../push";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface LogInput {
  opponentId: string;
  bestOf: number;
  setsMe: number;
  setsOpp: number;
  games?: GameScore[] | null; // from the submitter's side: a = me
  playedOn: string;
  /** Skip the duplicate warning ("Log as another match today"). */
  force?: boolean;
}

export type LogResult =
  | { kind: "logged"; id: string; opponentPhone: string | null }
  | { kind: "duplicate"; id: string; submittedByOpponent: boolean };

async function registeredOpponent(id: string) {
  const { data } = await db()
    .from("players")
    .select("id, status, auth_user_id, merged_into, phone")
    .eq("id", id)
    .maybeSingle();
  if (!data || data.status !== "active" || !data.auth_user_id || data.merged_into) throw new ActionError("not_registered");
  return data;
}

function check(me: string, input: Omit<LogInput, "force">, isAdmin: boolean) {
  const games = input.games?.length ? input.games : null;
  const err = validateMatch(
    { playerA: me, playerB: input.opponentId, bestOf: input.bestOf, setsA: input.setsMe, setsB: input.setsOpp, games, playedOn: input.playedOn },
    clubToday(),
    isAdmin,
  );
  if (err) throw new ActionError(err);
  return games;
}

export async function logMatch(input: LogInput): Promise<ActionResult<LogResult>> {
  return run(async () => {
    const me = await requirePlayer();
    // Non-admins can backdate 7 days; admins logging their *own* match get the same rule here
    // (admin entry of any match lives in the admin screens).
    const games = check(me.id, input, false);
    const opp = await registeredOpponent(input.opponentId);

    if (!input.force) {
      const { data: dup } = await db()
        .from("matches")
        .select("id, submitted_by")
        .eq("status", "pending")
        .eq("played_on", input.playedOn)
        .or(
          `and(player_a_id.eq.${me.id},player_b_id.eq.${opp.id}),and(player_a_id.eq.${opp.id},player_b_id.eq.${me.id})`,
        )
        .limit(1)
        .maybeSingle();
      if (dup) return { kind: "duplicate", id: dup.id, submittedByOpponent: dup.submitted_by === opp.id } as const;
    }

    const { data, error } = await db()
      .from("matches")
      .insert({
        player_a_id: me.id,
        player_b_id: opp.id,
        submitted_by: me.id,
        best_of: input.bestOf,
        sets_a: input.setsMe,
        sets_b: input.setsOpp,
        game_scores: games,
        status: "pending",
        played_on: input.playedOn,
        auto_confirm_at: new Date(Date.now() + DAY_MS).toISOString(),
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    if (me.lastBestOf !== input.bestOf) await db().from("players").update({ last_best_of: input.bestOf }).eq("id", me.id);

    await notify([opp.id], (t, name) => ({
      title: t.push.matchLogged(name(me)),
      body: t.push.matchLoggedBody(`${input.setsOpp}-${input.setsMe}`),
      url: `/matches/${data.id}`,
    }));
    return { kind: "logged", id: data.id, opponentPhone: opp.phone } as const;
  });
}

/** Loads a match and checks the caller's role in it. */
async function loadForPlayer(id: string) {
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
async function updatePending(id: string, patch: Record<string, unknown>) {
  const { data, error } = await db().from("matches").update(patch).eq("id", id).eq("status", "pending").select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length !== 1) throw new ActionError("already_updated");
}

export async function confirmMatch(id: string): Promise<ActionResult> {
  return run(async () => {
    const { isSubmitter, opponentId } = await loadForPlayer(id);
    if (isSubmitter) throw new ActionError("not_allowed");
    await updatePending(id, { status: "confirmed", confirm_source: "opponent", confirmed_at: new Date().toISOString() });
    updateTag("ratings");
    await notify([opponentId], (t) => ({ title: t.push.matchConfirmed, url: `/matches/${id}` }), { email: false });
    return undefined;
  });
}

export async function disputeMatch(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const { me, isSubmitter, opponentId } = await loadForPlayer(id);
    if (isSubmitter) throw new ActionError("not_allowed");
    const why = reason.trim().slice(0, 500);
    await updatePending(id, { status: "disputed", dispute_reason: why || null });
    await notify([opponentId], (t, name) => ({ title: t.push.matchDisputed(name(me)), url: `/matches/${id}` }));
    const admins = (await adminIds()).filter((a) => a !== me.id && a !== opponentId);
    await notify(admins, (t) => ({ title: t.push.disputeOpened, body: why || undefined, url: `/admin/matches` }));
    return undefined;
  });
}

export async function cancelMatch(id: string): Promise<ActionResult> {
  return run(async () => {
    const { me, isSubmitter, opponentId } = await loadForPlayer(id);
    if (!isSubmitter) throw new ActionError("not_allowed");
    await updatePending(id, { status: "cancelled", cancelled_at: new Date().toISOString() });
    await notify([opponentId], (t, name) => ({ title: t.push.matchCancelled(name(me)), url: `/matches/${id}` }), {
      email: false,
    });
    return undefined;
  });
}

export async function editMatch(id: string, input: Omit<LogInput, "opponentId" | "force">): Promise<ActionResult> {
  return run(async () => {
    const { me, m, isSubmitter, opponentId } = await loadForPlayer(id);
    if (!isSubmitter) throw new ActionError("not_allowed");
    // The submitter is always player A for player-logged matches.
    if (m.player_a_id !== me.id) throw new ActionError("not_allowed");
    const games = check(me.id, { ...input, opponentId }, false);
    await updatePending(id, {
      best_of: input.bestOf,
      sets_a: input.setsMe,
      sets_b: input.setsOpp,
      game_scores: games,
      played_on: input.playedOn,
      auto_confirm_at: new Date(Date.now() + DAY_MS).toISOString(),
    });
    await notify([opponentId], (t, name) => ({
      title: t.push.matchEdited(name(me)),
      body: t.push.matchEditedBody,
      url: `/matches/${id}`,
    }));
    return undefined;
  });
}

