"use server";

import { refresh, updateTag } from "next/cache";
import { after } from "next/server";
import { CLUB_DETAIL_KEYS, CLUB_DETAIL_MAX, type ClubDetails } from "@/lib/club-details";
import { isEmail, normalizeEmail, normalizePhone } from "@/lib/contact";
import { isMonday, isStartTime } from "@/lib/club-night";
import { clubToday, isIsoDate } from "@/lib/dates";
import { type GameScore, validateMatch } from "@/lib/validation/match";
import { audit } from "../audit";
import { ActionError, type ActionResult, requireAdmin, run } from "../auth";
import { type AvatarUploadUrls, commitAvatar, signAvatarUploads, signOriginalPhoto } from "../avatar";
import { CLUB_DETAILS_TAG } from "../club-details";
import { COMPETITION_TAG } from "../competition";
import { db } from "../db";
import { formatDay, type Dict } from "@/lib/i18n";
import { notify } from "../email";
import { notifyFollowersLater } from "../followers";
import { assertAdminMatchEditable, assertPlayersUnmerged } from "../match-confirm";
import { playerNames } from "../push";

// Every admin action re-reads the role (requireAdmin) and writes an audit row (PLAN.md §7, §11).

const MATCH_SELECT = "*";

interface MatchRow {
  id: string;
  player_a_id: string;
  player_b_id: string;
  sets_a: number;
  sets_b: number;
  played_on: string;
}

/**
 * Tells both players (not the admin acting, if they played) that an admin changed their match:
 * each gets the opponent's name and the score from their own side.
 */
function notifyPlayers(actorId: string, m: MatchRow, title: (t: Dict, opponent: string) => string) {
  // After the response: the admin doesn't wait for push and email delivery.
  after(() => sendToPlayers(actorId, m, title));
}

async function sendToPlayers(actorId: string, m: MatchRow, title: (t: Dict, opponent: string) => string) {
  const names = await playerNames([m.player_a_id, m.player_b_id]);
  const sides = [
    { me: m.player_a_id, opp: m.player_b_id, score: `${m.sets_a}-${m.sets_b}` },
    { me: m.player_b_id, opp: m.player_a_id, score: `${m.sets_b}-${m.sets_a}` },
  ];
  for (const side of sides) {
    if (side.me === actorId) continue;
    const opp = names.get(side.opp);
    await notify([side.me], (t, name) => ({
      title: title(t, opp ? name(opp) : "?"),
      body: t.push.scoreBody(side.score, formatDay(t, m.played_on)),
      url: `/matches/${m.id}`,
    }));
  }
}

const TRANSITION_TITLE: Record<Transition, (t: Dict, opponent: string) => string> = {
  void: (t, o) => t.push.adminVoided(o),
  unvoid: (t, o) => t.push.adminRestored(o),
  force_confirm: (t, o) => t.push.adminConfirmed(o),
  resolve_confirm: (t) => t.push.disputeResolved,
  resolve_void: (t) => t.push.disputeResolved,
};

// ------------------------------------------------------------------ matches

type Transition = "void" | "unvoid" | "force_confirm" | "resolve_confirm" | "resolve_void";

const TRANSITIONS: Record<Transition, { from: string; patch: () => Record<string, unknown> }> = {
  void: { from: "confirmed", patch: () => ({ status: "voided" }) },
  unvoid: { from: "voided", patch: () => ({ status: "confirmed", confirm_source: "admin", confirmed_at: new Date().toISOString() }) },
  force_confirm: { from: "pending", patch: () => ({ status: "confirmed", confirm_source: "admin", confirmed_at: new Date().toISOString() }) },
  resolve_confirm: { from: "disputed", patch: () => ({ status: "confirmed", confirm_source: "admin", confirmed_at: new Date().toISOString() }) },
  resolve_void: { from: "disputed", patch: () => ({ status: "voided" }) },
};

/** Status changes check the status they expect, so two admins can't clobber each other. */
export async function adminMatchTransition(id: string, kind: Transition): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const tr = TRANSITIONS[kind];
    if (!tr) throw new ActionError("not_allowed");
    // Pending matches can also be voided directly (e.g. a mistaken log nobody cancels).
    const from = kind === "void" ? ["confirmed", "pending"] : [tr.from];
    const { data: before } = await db().from("matches").select(MATCH_SELECT).eq("id", id).maybeSingle();
    if (!before) throw new ActionError("not_found");
    if (kind === "unvoid" || kind === "force_confirm" || kind === "resolve_confirm") {
      await assertPlayersUnmerged([before.player_a_id, before.player_b_id]);
    }
    const { data, error } = await db().from("matches").update(tr.patch()).eq("id", id).in("status", from).select(MATCH_SELECT);
    if (error) throw new Error(error.message);
    if (!data || data.length !== 1) throw new ActionError("already_updated");
    await audit(me, `match.${kind}`, "match", id, before, data[0]);
    updateTag("ratings");
    notifyPlayers(me.id, data[0], TRANSITION_TITLE[kind]);
    // Newly confirmed. A match that was confirmed before (restored, or disputed afterwards) was announced then.
    if ((kind === "force_confirm" || kind === "resolve_confirm") && !before.confirmed_at) notifyFollowersLater([id]);
    return undefined;
  });
}

export interface AdminMatchInput {
  playerA: string;
  playerB: string;
  bestOf: number;
  setsA: number;
  setsB: number;
  games?: GameScore[] | null;
  playedOn: string;
}

async function checkRegistered(ids: string[]) {
  const { data } = await db().from("players").select("id, status, auth_user_id, merged_into").in("id", ids);
  const ok = (id: string) => data?.some((p) => p.id === id && p.status === "active" && p.auth_user_id && !p.merged_into);
  if (!ids.every(ok)) throw new ActionError("not_registered");
}

function validated(input: AdminMatchInput) {
  const games = input.games?.length ? input.games : null;
  const err = validateMatch({ ...input, games }, clubToday(), true);
  if (err) throw new ActionError(err);
  return games;
}

/** Admin entry: any two registered players, confirmed immediately. */
export async function adminEnterMatch(input: AdminMatchInput): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const me = await requireAdmin();
    const games = validated(input);
    await checkRegistered([input.playerA, input.playerB]);
    const now = new Date().toISOString();
    const { data, error } = await db()
      .from("matches")
      .insert({
        player_a_id: input.playerA,
        player_b_id: input.playerB,
        submitted_by: me.id,
        best_of: input.bestOf,
        sets_a: input.setsA,
        sets_b: input.setsB,
        game_scores: games,
        status: "confirmed",
        confirm_source: "admin",
        confirmed_at: now,
        played_on: input.playedOn,
      })
      .select(MATCH_SELECT)
      .single();
    if (error) throw new Error(error.message);
    await audit(me, "match.enter", "match", data.id, null, data);
    updateTag("ratings");
    notifyPlayers(me.id, data, (t, o) => t.push.adminAdded(o));
    notifyFollowersLater([data.id]);
    return { id: data.id as string };
  });
}

/** Edit score/date of any match (players unchanged). A disputed match can be edited, then confirmed. */
export async function adminEditMatch(
  id: string,
  input: Omit<AdminMatchInput, "playerA" | "playerB">,
): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { data: before } = await db().from("matches").select(MATCH_SELECT).eq("id", id).maybeSingle();
    if (!before) throw new ActionError("not_found");
    assertAdminMatchEditable(before.status);
    const games = validated({ ...input, playerA: before.player_a_id, playerB: before.player_b_id });
    const { data, error } = await db()
      .from("matches")
      .update({ best_of: input.bestOf, sets_a: input.setsA, sets_b: input.setsB, game_scores: games, played_on: input.playedOn })
      .eq("id", id)
      .eq("status", before.status)
      .select(MATCH_SELECT);
    if (error) throw new Error(error.message);
    if (!data || data.length !== 1) throw new ActionError("already_updated");
    await audit(me, "match.edit", "match", id, before, data[0]);
    updateTag("ratings");
    notifyPlayers(me.id, data[0], (t, o) => t.push.adminEdited(o));
    return undefined;
  });
}

// ------------------------------------------------------------------ players

export interface PlayerInput {
  displayName: string;
  displayNameHe?: string | null;
  email?: string | null;
  phone?: string | null;
}

function cleanPlayer(input: PlayerInput) {
  const displayName = input.displayName.trim().replace(/\s+/g, " ");
  const displayNameHe = input.displayNameHe?.trim().replace(/\s+/g, " ") || null;
  if (!displayName || displayName.length > 60 || (displayNameHe?.length ?? 0) > 60) throw new ActionError("name_required");
  const email = input.email?.trim() ? normalizeEmail(input.email) : null;
  if (email && !isEmail(email)) throw new ActionError("invalid_email");
  const phone = input.phone?.trim() ? normalizePhone(input.phone) : null;
  if (input.phone?.trim() && !phone) throw new ActionError("invalid_phone");
  return { displayName, displayNameHe, email, phone };
}

const isUniqueViolation = (e: { code?: string } | null) => e?.code === "23505";

export async function adminAddPlayer(input: PlayerInput): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const me = await requireAdmin();
    const p = cleanPlayer(input);
    const { data, error } = await db()
      .from("players")
      .insert({ display_name: p.displayName, display_name_he: p.displayNameHe, email: p.email, phone: p.phone })
      .select("*")
      .single();
    if (isUniqueViolation(error)) throw new ActionError("email_taken");
    if (error) throw new Error(error.message);
    await audit(me, "player.add", "player", data.id, null, data);
    updateTag("ratings");
    return { id: data.id as string };
  });
}

export async function adminUpdatePlayer(id: string, input: PlayerInput): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const p = cleanPlayer(input);
    const { data: before } = await db().from("players").select("*").eq("id", id).maybeSingle();
    if (!before) throw new ActionError("not_found");
    const patch: Record<string, unknown> = { display_name: p.displayName, display_name_he: p.displayNameHe, phone: p.phone };
    // Email is editable only while the player has never logged in (§7).
    if (p.email !== before.email) {
      if (before.auth_user_id) throw new ActionError("email_locked");
      patch.email = p.email;
    }
    const { data, error } = await db().from("players").update(patch).eq("id", id).select("*").single();
    if (isUniqueViolation(error)) throw new ActionError("email_taken");
    if (error) throw new Error(error.message);
    await audit(me, "player.edit", "player", id, before, data);
    updateTag("ratings");
    return undefined;
  });
}

async function photoTarget(id: string) {
  const { data } = await db().from("players").select("id, avatar_path, avatar_version, merged_into").eq("id", id).maybeSingle();
  if (!data || data.merged_into) throw new ActionError("not_found");
  return data;
}

/** An admin adds or changes a player's photo. Step 1: signed upload URLs for that player's files. */
export async function adminAvatarUploadUrls(id: string, original: boolean): Promise<ActionResult<AvatarUploadUrls>> {
  return run(async () => {
    await requireAdmin();
    return signAvatarUploads((await photoTarget(id)).id, original);
  });
}

/** A short-lived link to a player's full photo, to change its crop; null if none was kept. */
export async function adminAvatarOriginalUrl(id: string): Promise<ActionResult<string | null>> {
  return run(async () => {
    await requireAdmin();
    const p = await photoTarget(id);
    return signOriginalPhoto({ id: p.id, avatarPath: p.avatar_path });
  });
}

/** Step 2: point the player's profile at the uploaded photo. */
export async function adminAvatarCommit(id: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const p = await photoTarget(id);
    const before = { avatar_path: p.avatar_path, avatar_version: p.avatar_version };
    const next = await commitAvatar({ id: p.id, avatarPath: p.avatar_path, avatarVersion: p.avatar_version });
    await audit(me, "player.photo", "player", id, before, next);
    updateTag("ratings");
    return undefined;
  });
}

async function adminCount() {
  const { count } = await db()
    .from("players")
    .select("id", { count: "exact", head: true })
    .eq("role", "admin")
    .eq("status", "active");
  return count ?? 0;
}

export async function adminSetPlayerStatus(id: string, status: "active" | "deactivated"): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { data: before } = await db().from("players").select("*").eq("id", id).maybeSingle();
    if (!before || before.merged_into) throw new ActionError("not_found");
    if (status === "deactivated" && before.role === "admin" && (await adminCount()) <= 1) throw new ActionError("last_admin");
    const { data, error } = await db().from("players").update({ status }).eq("id", id).select("*").single();
    if (error) throw new Error(error.message);
    await audit(me, status === "active" ? "player.reactivate" : "player.deactivate", "player", id, before, data);
    updateTag("ratings");
    return undefined;
  });
}

export async function adminSetRole(id: string, role: "player" | "admin"): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { data: before } = await db().from("players").select("*").eq("id", id).maybeSingle();
    if (!before || before.merged_into) throw new ActionError("not_found");
    if (role === "admin" && before.status !== "active") throw new ActionError("not_allowed");
    if (role === "player" && before.role === "admin" && (await adminCount()) <= 1) throw new ActionError("last_admin");
    const { data, error } = await db().from("players").update({ role }).eq("id", id).select("*").single();
    if (error) throw new Error(error.message);
    await audit(me, role === "admin" ? "player.make_admin" : "player.remove_admin", "player", id, before, data);
    refresh(); // role isn't in the cached snapshot: re-render the admin page in this response
    return undefined;
  });
}

/** Club staff get no badges or highlights, and can't redeem prizes. Everything else works as for any player. */
export async function adminSetClubStaff(id: string, staff: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { data: before } = await db().from("players").select("*").eq("id", id).maybeSingle();
    if (!before || before.merged_into) throw new ActionError("not_found");
    const { data, error } = await db().from("players").update({ club_staff: staff === true }).eq("id", id).select("*").single();
    if (error) throw new Error(error.message);
    await audit(me, staff === true ? "player.make_staff" : "player.remove_staff", "player", id, before, data);
    updateTag("ratings");
    return undefined;
  });
}

/** One transaction in Postgres (merge_players); it writes its own audit row. */
export async function adminMergePlayers(sourceId: string, targetId: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { error } = await db().rpc("merge_players", { source_id: sourceId, target_id: targetId, actor_id: me.id });
    if (error) {
      if (/both profiles have logins/.test(error.message)) throw new ActionError("both_logins");
      if (/same player|already merged|merged away|not found/.test(error.message)) throw new ActionError("not_allowed");
      throw new Error(error.message);
    }
    updateTag("ratings");
    return undefined;
  });
}

/** After raw edits in Supabase Studio, which skip the app's cache invalidation. */
export async function adminRefreshRatings(): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    updateTag("ratings");
    updateTag(COMPETITION_TAG);
    updateTag(CLUB_DETAILS_TAG);
    await audit(me, "ratings.refresh", "system", null, null, null);
    return undefined;
  });
}

// ------------------------------------------------------------------ club settings

/** Allowed range per setting; the database checks the same bounds. */
export type ClubSetting =
  | "provisional_matches"
  | "inactive_after_days"
  | "confirm_hours_loser"
  | "confirm_hours_winner"
  | "dispute_hours";
const SETTING_RANGE: Record<ClubSetting, [number, number]> = {
  provisional_matches: [1, 20],
  inactive_after_days: [7, 365],
  confirm_hours_loser: [1, 168],
  confirm_hours_winner: [1, 168],
  dispute_hours: [0, 168],
};

/**
 * provisional_matches: rated matches before a player is ranked. inactive_after_days: days without a match
 * before they move to Inactive. Either re-sorts the ladder for everyone.
 */
export async function adminSetClubSetting(key: ClubSetting, n: number): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const range = SETTING_RANGE[key];
    if (!range) throw new ActionError("not_allowed");
    if (!Number.isInteger(n) || n < range[0] || n > range[1]) throw new ActionError("invalid_number");
    const { data: before } = await db().from("club_settings").select(key).maybeSingle();
    const { error } = await db().from("club_settings").update({ [key]: n }).eq("id", true);
    if (error) throw new Error(error.message);
    await audit(me, `settings.${key}`, "system", null, before, { [key]: n });
    updateTag("ratings");
    return undefined;
  });
}

/** The club's business details, shown to everyone in the terms and the privacy policy. Empty = not shown. */
export async function adminSetClubDetails(input: ClubDetails): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const next = Object.fromEntries(
      CLUB_DETAIL_KEYS.map((k) => {
        const v: unknown = input?.[k];
        if (typeof v !== "string" || v.trim().length > CLUB_DETAIL_MAX) throw new ActionError("not_allowed");
        return [k, v.trim()];
      }),
    ) as ClubDetails;
    if (next.email && !isEmail(next.email)) throw new ActionError("invalid_email");
    const { data: before } = await db().from("club_details").select(CLUB_DETAIL_KEYS.join(", ")).maybeSingle();
    const { error } = await db().from("club_details").update(next).eq("id", true);
    if (error) throw new Error(error.message);
    await audit(me, "settings.club_details", "system", null, before, next);
    updateTag(CLUB_DETAILS_TAG);
    return undefined;
  });
}

/** The Monday CholeX night reminder: on or off, and the start time it mentions. */
export async function adminSetClubNight(input: { enabled?: boolean; startTime?: string }): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const next: { enabled?: boolean; start_time?: string } = {};
    if (input.enabled !== undefined) next.enabled = !!input.enabled;
    if (input.startTime !== undefined) {
      if (typeof input.startTime !== "string" || !isStartTime(input.startTime)) throw new ActionError("invalid_start_time");
      next.start_time = input.startTime;
    }
    const { data: before } = await db().from("club_night").select("enabled, start_time").maybeSingle();
    const { error } = await db().from("club_night").update(next).eq("id", true);
    if (error) throw new Error(error.message);
    await audit(me, "settings.club_night", "system", null, before, { ...before, ...next });
    refresh();
    return undefined;
  });
}

/** Turns one Monday's CholeX night off (no reminder) or back on. */
export async function adminSetClubNightDay(day: string, on: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (typeof day !== "string" || !isIsoDate(day) || !isMonday(day)) throw new ActionError("not_allowed");
    const skips = db().from("club_night_skips");
    const { error } = on ? await skips.delete().eq("day", day) : await skips.upsert({ day });
    if (error) throw new Error(error.message);
    await audit(me, "settings.club_night_day", "system", null, { day, on: !on }, { day, on: !!on });
    refresh();
    return undefined;
  });
}
