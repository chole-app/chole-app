"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { clubToday } from "@/lib/dates";
import { type Dict, formatDay } from "@/lib/i18n";
import { confirmHoursFor } from "@/lib/rating/replay";
import { type GameScore, validateMatch } from "@/lib/validation/match";
import { ActionError, type ActionResult, requirePlayer, run } from "../auth";
import { db } from "../db";
import { emailAdmins, notify, notifyLater } from "../email";
import { confirmAsOpponent, confirmManyAsOpponent, disputeAs, loadForPlayer, updatePending } from "../match-confirm";
import { adminIds } from "../push";
import { readClubRules } from "../queries";

const HOUR_MS = 60 * 60 * 1000;

const confirmButtons = (t: Dict, matchId: string) => ({
  matchId,
  confirmLabel: t.push.confirmAction,
  openLabel: t.push.openAction,
  doneTitle: t.push.confirmedByYou,
});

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
  | { kind: "logged"; id: string; opponentPhone: string | null; confirmHours: number }
  | { kind: "duplicate"; id: string; submittedByOpponent: boolean };

async function registeredOpponent(id: string) {
  const { data } = await db()
    .from("players")
    .select("id, status, auth_user_id, merged_into, phone, display_name, display_name_he")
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
    if (!me.phone) throw new ActionError("phone_required");
    // Non-admins can backdate 7 days; admins logging their *own* match get the same rule here
    // (admin entry of any match lives in the admin screens).
    const games = check(me.id, input, false);
    // The opponent check and the duplicate check run together (one round trip less).
    // The id goes into a filter string, so it must be a plain UUID first.
    if (!/^[0-9a-f-]{36}$/i.test(input.opponentId)) throw new ActionError("not_registered");
    const [opp, dup, rules] = await Promise.all([
      registeredOpponent(input.opponentId),
      input.force
        ? null
        : db()
            .from("matches")
            .select("id, submitted_by")
            .eq("status", "pending")
            .eq("played_on", input.playedOn)
            .or(
              `and(player_a_id.eq.${me.id},player_b_id.eq.${input.opponentId}),and(player_a_id.eq.${input.opponentId},player_b_id.eq.${me.id})`,
            )
            .limit(1)
            .maybeSingle()
            .then((r) => r.data),
      readClubRules(),
    ]);
    if (dup) return { kind: "duplicate", id: dup.id, submittedByOpponent: dup.submitted_by === opp.id } as const;

    const confirmHours = confirmHoursFor(input.setsMe, input.setsOpp, rules);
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
        auto_confirm_at: new Date(Date.now() + confirmHours * HOUR_MS).toISOString(),
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    // Only pre-selects "best of" next time: not worth making the player wait for it.
    if (me.lastBestOf !== input.bestOf) {
      after(async () => {
        await db().from("players").update({ last_best_of: input.bestOf }).eq("id", me.id);
      });
    }

    notifyLater([opp.id], (t, name) => ({
      title: t.push.matchLogged(name(me)),
      body: t.push.matchLoggedBody(`${input.setsOpp}-${input.setsMe}`, confirmHours),
      url: `/matches/${data.id}`,
      confirm: confirmButtons(t, data.id),
    }));
    const oppName = { displayName: opp.display_name as string, displayNameHe: opp.display_name_he as string | null };
    after(() =>
      emailAdmins(
        "matches",
        (t, name) => ({
          title: t.push.adminMatchLogged(name(me), name(oppName), `${input.setsMe}-${input.setsOpp}`),
          body: t.push.adminMatchLoggedBody(formatDay(t, input.playedOn)),
          url: `/matches/${data.id}`,
        }),
        { except: [me.id, opp.id] },
      ),
    );
    return { kind: "logged", id: data.id, opponentPhone: opp.phone, confirmHours } as const;
  });
}

export async function confirmMatch(id: string): Promise<ActionResult> {
  return run(async () => {
    await confirmAsOpponent(id);
    updateTag("ratings");
    return undefined;
  });
}

export async function confirmMatches(ids: string[]): Promise<ActionResult<{ confirmed: number }>> {
  return run(async () => {
    const res = await confirmManyAsOpponent(ids);
    updateTag("ratings");
    return res;
  });
}

export async function disputeMatch(id: string, reason: string): Promise<ActionResult> {
  return run(async () => {
    const [{ me, m, isSubmitter, opponentId }, rules] = await Promise.all([loadForPlayer(id), readClubRules()]);
    const why = reason.trim().slice(0, 500);
    const { counted } = await disputeAs(m, isSubmitter, why || null, rules.disputeHours);
    if (counted) updateTag("ratings"); // it leaves the ladder until an admin decides
    else refresh(); // pending matches aren't in the cached snapshot: re-render the page in this response
    notifyLater([opponentId], (t, name) => ({ title: t.push.matchDisputed(name(me)), url: `/matches/${id}` }));
    after(async () => {
      const admins = (await adminIds()).filter((a) => a !== me.id && a !== opponentId);
      await notify(admins, (t) => ({ title: t.push.disputeOpened, body: why || undefined, url: "/admin" }));
    });
    return undefined;
  });
}

export async function cancelMatch(id: string): Promise<ActionResult> {
  return run(async () => {
    const { me, isSubmitter, opponentId } = await loadForPlayer(id);
    if (!isSubmitter) throw new ActionError("not_allowed");
    await updatePending(id, { status: "cancelled", cancelled_at: new Date().toISOString() });
    refresh();
    notifyLater([opponentId], (t, name) => ({ title: t.push.matchCancelled(name(me)), url: `/matches/${id}` }), {
      email: false,
    });
    return undefined;
  });
}

export async function editMatch(id: string, input: Omit<LogInput, "opponentId" | "force">): Promise<ActionResult> {
  return run(async () => {
    const [{ me, m, isSubmitter, opponentId }, rules] = await Promise.all([loadForPlayer(id), readClubRules()]);
    if (!isSubmitter) throw new ActionError("not_allowed");
    // The submitter is always player A for player-logged matches.
    if (m.player_a_id !== me.id) throw new ActionError("not_allowed");
    const games = check(me.id, { ...input, opponentId }, false);
    const confirmHours = confirmHoursFor(input.setsMe, input.setsOpp, rules);
    await updatePending(id, {
      best_of: input.bestOf,
      sets_a: input.setsMe,
      sets_b: input.setsOpp,
      game_scores: games,
      played_on: input.playedOn,
      auto_confirm_at: new Date(Date.now() + confirmHours * HOUR_MS).toISOString(),
    });
    refresh();
    notifyLater([opponentId], (t, name) => ({
      title: t.push.matchEdited(name(me)),
      body: t.push.matchEditedBody,
      url: `/matches/${id}`,
      confirm: confirmButtons(t, id),
    }));
    return undefined;
  });
}

