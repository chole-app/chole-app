import "server-only";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { connection } from "next/server";
import { after } from "next/server";
import { cache } from "react";
import { clubToday } from "@/lib/dates";
import { daySummary } from "@/lib/rating/day";
import { type ClubRules, DEFAULT_RULES, type MatchDelta, type RatedMatch, type ReplayPlayer, type ReplayResult, replay, withNow } from "@/lib/rating/replay";
import type { GameScore } from "@/lib/validation/match";
import { avatarUrl, db } from "./db";

// ------------------------------------------------------------------ public shapes (no email/phone/auth)

export interface PublicPlayer {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
  status: "active" | "deactivated";
  registered: boolean;
  mergedInto: string | null;
  /** Club staff (Admin → Players): no badges or highlights, and no redeeming of prizes. */
  clubStaff: boolean;
}

export type MatchStatus = "pending" | "confirmed" | "disputed" | "voided" | "cancelled";

export interface PublicMatch {
  id: string;
  a: string;
  b: string;
  bestOf: 3 | 5 | 7;
  setsA: number;
  setsB: number;
  games: GameScore[] | null;
  status: MatchStatus;
  confirmSource: "opponent" | "auto_24h" | "admin" | "import" | null;
  playedOn: string;
  createdAt: string;
  submittedBy: string | null;
  autoConfirmAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  disputedAt: string | null;
}

export const PLAYER_COLUMNS =
  "id, display_name, display_name_he, avatar_path, avatar_version, status, auth_user_id, merged_into, club_staff";
export const MATCH_COLUMNS =
  "id, player_a_id, player_b_id, best_of, sets_a, sets_b, game_scores, status, confirm_source, played_on, created_at, submitted_by, auto_confirm_at, confirmed_at, cancelled_at, disputed_at";

/* eslint-disable @typescript-eslint/no-explicit-any */
export const toPublicPlayer = (r: any): PublicPlayer => ({
  id: r.id,
  displayName: r.display_name,
  displayNameHe: r.display_name_he,
  avatarUrl: avatarUrl(r.avatar_path, r.avatar_version),
  status: r.status,
  registered: r.auth_user_id !== null,
  mergedInto: r.merged_into,
  clubStaff: r.club_staff,
});

export const toPublicMatch = (r: any): PublicMatch => ({
  id: r.id,
  a: r.player_a_id,
  b: r.player_b_id,
  bestOf: r.best_of,
  setsA: r.sets_a,
  setsB: r.sets_b,
  games: r.game_scores,
  status: r.status,
  confirmSource: r.confirm_source,
  playedOn: r.played_on,
  createdAt: r.created_at,
  submittedBy: r.submitted_by,
  autoConfirmAt: r.auto_confirm_at,
  confirmedAt: r.confirmed_at,
  cancelledAt: r.cancelled_at,
  disputedAt: r.disputed_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export const toRated = (m: PublicMatch): RatedMatch => ({
  id: m.id,
  playerA: m.a,
  playerB: m.b,
  setsA: m.setsA,
  setsB: m.setsB,
  playedOn: m.playedOn,
  createdAt: m.createdAt,
});

// ------------------------------------------------------------------ snapshot

interface Snapshot {
  version: string;
  players: PublicPlayer[];
  /** Matches that count for ratings: confirmed only (overdue pending are added per request). */
  matches: PublicMatch[];
  /** club_settings */
  rules: ClubRules;
}

async function rateState(): Promise<{ version: string; overdue: string[] }> {
  const { data, error } = await db().rpc("rating_state");
  if (error) throw new Error(`rating_state: ${error.message}`);
  return data as { version: string; overdue: string[] };
}

const CLUB_SETTINGS_COLUMNS =
  "provisional_matches, inactive_after_days, confirm_hours_loser, confirm_hours_winner, dispute_hours";

/* eslint-disable @typescript-eslint/no-explicit-any */
const toRules = (c: any): ClubRules => ({
  provisionalMatches: c?.provisional_matches ?? DEFAULT_RULES.provisionalMatches,
  inactiveAfterDays: c?.inactive_after_days ?? DEFAULT_RULES.inactiveAfterDays,
  bo5WeightPct: DEFAULT_RULES.bo5WeightPct,
  bo7WeightPct: DEFAULT_RULES.bo7WeightPct,
  startingRating: DEFAULT_RULES.startingRating,
  startingRd: DEFAULT_RULES.startingRd,
  confirmHoursLoser: c?.confirm_hours_loser ?? DEFAULT_RULES.confirmHoursLoser,
  confirmHoursWinner: c?.confirm_hours_winner ?? DEFAULT_RULES.confirmHoursWinner,
  disputeHours: c?.dispute_hours ?? DEFAULT_RULES.disputeHours,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Uncached read of club_settings (for Server Actions and tests outside Next.js cache). */
export async function readClubRules(): Promise<ClubRules> {
  const { data, error } = await db().from("club_settings").select(CLUB_SETTINGS_COLUMNS).maybeSingle();
  if (error) throw new Error(`club_settings: ${error.message}`);
  return toRules(data);
}

/**
 * Just the club settings (How it works, admin settings), without the whole ladder. Cached with the ratings
 * tag: adminSetClubSetting and the admin "Refresh ratings" button call updateTag('ratings').
 */
export async function getClubRules(): Promise<ClubRules> {
  "use cache";
  cacheTag("ratings");
  cacheLife("hours");
  return readClubRules();
}

const UUID_RE = /^[0-9a-f-]{36}$/i;
const PAGE_SIZE = 1000;

/** Fetches all rows from a PostgREST query across the 1,000-row max_rows boundary. */
export async function paginate<T>(
  label: string,
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = PAGE_SIZE,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(`${label}: ${error.message}`);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < pageSize) return out;
  }
}

/** Reads the snapshot's tables. `version` must be read BEFORE them (a newer version only means a reload). */
export async function loadSnapshot(knownVersion?: string): Promise<Snapshot> {
  // Sequential on purpose: data newer than its version only causes a reload; the reverse would be served stale.
  const version = knownVersion ?? (await rateState()).version;
  const [players, matches, c] = await Promise.all([
    paginate("players", (from, to) =>
      db().from("players").select(PLAYER_COLUMNS).order("created_at").order("id").range(from, to),
    ),
    paginate("matches", (from, to) =>
      db().from("matches").select(MATCH_COLUMNS).eq("status", "confirmed").order("id").range(from, to),
    ),
    db().from("club_settings").select(CLUB_SETTINGS_COLUMNS).maybeSingle(),
  ]);
  if (c.error) throw new Error(`club_settings: ${c.error.message}`);
  return {
    version,
    players: players.map(toPublicPlayer),
    matches: matches.map(toPublicMatch),
    rules: toRules(c.data),
  };
}

/** Cached, clock-free snapshot (tag 'ratings'). Writes call updateTag('ratings'). */
async function cachedSnapshot(): Promise<Snapshot> {
  "use cache";
  cacheTag("ratings");
  cacheLife({ stale: 60, revalidate: 300, expire: 3600 });
  return loadSnapshot();
}

export interface Ratings {
  players: PublicPlayer[];
  byId: Record<string, PublicPlayer>;
  /** Matches counted in the ratings (confirmed + overdue pending). */
  rated: PublicMatch[];
  result: ReplayResult;
  today: string;
  now: Date;
}

/**
 * The ladder state for this request. Always correct: if the cached snapshot is stale (version check) it
 * reloads; overdue pending matches are counted immediately and finalized after the response.
 */
export const getRatings = cache(async (): Promise<Ratings> => {
  await connection();
  const [state, cached] = await Promise.all([rateState(), cachedSnapshot()]);
  // A mismatch means a write that didn't invalidate the cache (an auto-confirm, a raw edit in Studio).
  const snap = cached.version === state.version ? cached : await loadSnapshot(state.version);

  let rated = snap.matches;
  if (state.overdue.length) {
    const { data } = await db().from("matches").select(MATCH_COLUMNS).in("id", state.overdue).eq("status", "pending");
    rated = [...rated, ...(data ?? []).map(toPublicMatch)];
    after(async () => {
      const { finalizeOverdue } = await import("./finalize");
      // Confirmed now: refresh the cached snapshot too, or every request would reload it until it expires.
      if ((await finalizeOverdue()) > 0) revalidateTag("ratings", { expire: 0 });
    });
  }

  const now = new Date();
  const result = replay(
    snap.players.map((p) => p.id),
    rated.map(toRated),
    snap.rules,
  );
  return {
    players: snap.players,
    byId: Object.fromEntries(snap.players.map((p) => [p.id, p])),
    rated,
    result,
    today: clubToday(now),
    now,
  };
});

export const replayPlayers = (players: PublicPlayer[]): ReplayPlayer[] =>
  players
    .filter((p) => !p.mergedInto)
    .map((p) => ({ id: p.id, name: p.displayName, status: p.status, staff: p.clubStaff }));

export async function getLadder() {
  const r = await getRatings();
  return { ...r, ladder: withNow(r.result, replayPlayers(r.players), r.today) };
}

// ------------------------------------------------------------------ uncached per-page reads

/** One match (per request: the page and its link-preview metadata share the read). */
export const getMatch = cache(async (id: string): Promise<(PublicMatch & { disputeReason: string | null }) | null> => {
  if (!UUID_RE.test(id)) return null;
  const { data } = await db().from("matches").select(`${MATCH_COLUMNS}, dispute_reason`).eq("id", id).maybeSingle();
  return data ? { ...toPublicMatch(data), disputeReason: data.dispute_reason } : null;
});

/**
 * Not a public shape: a player's phone, for the WhatsApp reminder the submitter of a pending match sends
 * their opponent. Call it only for that case.
 */
export async function opponentPhone(playerId: string): Promise<string | null> {
  const { data } = await db().from("players").select("phone").eq("id", playerId).maybeSingle();
  return data?.phone ?? null;
}

/** Matches played on a day that are still waiting for confirmation (club TV's "today"). */
export async function getPendingOn(day: string): Promise<PublicMatch[]> {
  const { data } = await db().from("matches").select(MATCH_COLUMNS).eq("status", "pending").eq("played_on", day);
  return (data ?? []).map(toPublicMatch);
}

/** Pending/disputed matches involving a player (the "Action required" list). */
export const getOpenMatchesFor = cache(async (playerId: string): Promise<PublicMatch[]> => {
  const { data } = await db()
    .from("matches")
    .select(MATCH_COLUMNS)
    .in("status", ["pending", "disputed"])
    .or(`player_a_id.eq.${playerId},player_b_id.eq.${playerId}`)
    .order("created_at", { ascending: false });
  return (data ?? []).map(toPublicMatch);
});

/** The nav badge: pending matches the other player logged, waiting for this player's confirmation. A count only. */
export const countAwaitingMe = cache(async (playerId: string): Promise<number> => {
  const { count } = await db()
    .from("matches")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .gt("auto_confirm_at", new Date().toISOString())
    .neq("submitted_by", playerId)
    .or(`player_a_id.eq.${playerId},player_b_id.eq.${playerId}`);
  return count ?? 0;
});

export interface ExternalResult {
  id: string;
  opponentName: string;
  won: boolean;
  setsFor: number;
  setsAgainst: number;
  eventName: string | null;
  playedOn: string;
}

export async function getExternalResults(playerId: string): Promise<ExternalResult[]> {
  if (!UUID_RE.test(playerId)) return [];
  const { data } = await db()
    .from("external_results")
    .select("id, opponent_name, won, sets_for, sets_against, event_name, played_on")
    .eq("player_id", playerId)
    .order("played_on", { ascending: false });
  return (data ?? []).map((r) => ({
    id: r.id,
    opponentName: r.opponent_name,
    won: r.won,
    setsFor: r.sets_for,
    setsAgainst: r.sets_against,
    eventName: r.event_name,
    playedOn: r.played_on,
  }));
}

// ------------------------------------------------------------------ one club day (/today, /tv/today)

/** The day's results: counted matches plus those still pending (newest first), and its table and awards. */
/** Today's club-night data, started together with the ladder rather than after it (getRatings is shared per request). */
export async function getToday() {
  await connection(); // the clock: request time
  return getDay(clubToday());
}

export async function getDay(day: string) {
  const [r, pendingOn] = await Promise.all([getRatings(), getPendingOn(day)]);
  const counted = r.rated.filter((m) => m.playedOn === day);
  const countedIds = new Set(counted.map((m) => m.id));
  const pending = pendingOn.filter((m) => !countedIds.has(m.id));
  const matches = [...counted, ...pending].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const summary = daySummary(
    matches.map((m) => ({ id: m.id, a: m.a, b: m.b, setsA: m.setsA, setsB: m.setsB, counted: countedIds.has(m.id) })),
    r.result.deltas,
    new Set(r.players.filter((p) => p.clubStaff).map((p) => p.id)),
  );
  return { ...r, day, matches, countedIds, summary };
}

/**
 * What a pending (or disputed) match would do to both ratings if it were confirmed now: the full history
 * replayed with just this match added. Matches that already count are left out (their real delta is in
 * result.deltas).
 */
export function projectedDeltas(r: Ratings, matches: readonly PublicMatch[]): Record<string, MatchDelta> {
  const out: Record<string, MatchDelta> = {};
  const base = r.rated.map(toRated);
  const ids = r.players.map((p) => p.id);
  for (const m of matches) {
    if (r.result.deltas[m.id] || (m.status !== "pending" && m.status !== "disputed")) continue;
    if (!r.byId[m.a] || !r.byId[m.b]) continue;
    const d = replay(ids, [...base, toRated(m)], r.result.rules).deltas[m.id];
    if (d) out[m.id] = d;
  }
  return out;
}
