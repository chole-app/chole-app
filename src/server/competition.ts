import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  activeMonth,
  COMPETITION_NUMBER_KEYS,
  type CompetitionConfig,
  type MatchPoints,
  matchPoints,
  type NextMatchPoints,
  nextMatchPoints,
  type PrizeItem,
  type PrizeRedemption,
  type PrizeRedemptionStatus,
  type Score,
  type TotalScore,
  rulesFor,
  scoreMonth,
  scoreMonths,
  type PointBalance,
  pointBalance,
} from "@/lib/competition";
import { clubToday, monthOf, monthStart } from "@/lib/dates";
import { disputeDeadline } from "@/lib/dispute";
import { getMe, type Me } from "./auth";
import { db, prizeImageUrl } from "./db";
import { getOpenMatchesFor, getRatings, type PublicMatch, type PublicPlayer, type Ratings, toRated } from "./queries";

export const COMPETITION_TAG = "competition";

const COLUMNS = ["visible", "first_month", "ils_per_point", "month_rules", ...COMPETITION_NUMBER_KEYS].join(", ");

export async function readCompetitionConfig(): Promise<CompetitionConfig> {
  const { data, error } = await db().from("competition_settings").select(COLUMNS).single();
  if (error) throw new Error(`competition_settings: ${error.message}`);
  return data as unknown as CompetitionConfig;
}

/**
 * Cached for long, because every page's static shell reads it (the navigation). Every change in
 * Admin → Prizes, and the admin "Refresh ratings" button, call updateTag('competition').
 */
export async function getCompetitionConfig(): Promise<CompetitionConfig> {
  "use cache";
  cacheTag(COMPETITION_TAG);
  cacheLife("days");
  return readCompetitionConfig();
}

/** For the navigation on every page, so a failure here only hides the tab. */
export async function competitionIsPublic(): Promise<boolean> {
  try {
    return (await getCompetitionConfig()).visible;
  } catch (e) {
    console.error(e);
    return false;
  }
}

const isAdmin = (me: Me | null) => me?.role === "admin" && me.status === "active";

export async function canSeeCompetition(me: Me | null): Promise<boolean> {
  return isAdmin(me) || (await competitionIsPublic());
}

/** Guard for the competition pages: the same people who see the tab. */
export async function competitionPage(): Promise<{ me: Me | null; admin: boolean; config: CompetitionConfig }> {
  const [me, config] = await Promise.all([getMe(), getCompetitionConfig()]);
  if (!config.visible && !isAdmin(me)) redirect("/");
  return { me: me?.status === "active" ? me : null, admin: isAdmin(me), config };
}

/** A merged player's rows belong to the player they were merged into. */
const liveId = (byId: Record<string, PublicPlayer>, id: string): string => {
  let p = byId[id];
  while (p?.mergedInto && byId[p.mergedInto]) p = byId[p.mergedInto];
  return p?.id ?? id;
};

/** Whether I'm club staff. Notes about staff are shown only to them. */
export async function isClubStaff(me: Me | null): Promise<boolean> {
  if (!me) return false;
  const { byId } = await getRatings();
  return !!byId[liveId(byId, me.id)]?.clubStaff;
}

/** One month's points breakdown for all players, computed from rated matches. */
export async function getMonthPoints(month: string, config: CompetitionConfig) {
  const r = await getRatings();
  const rules = rulesFor(month, config);
  const scores = scoreMonth(month, r.rated.map(toRated), r.result, rules);
  return { scores, byId: r.byId, rules };
}

/** Everyone's points since the first month (they never expire), and the same without the matches that can still be disputed. */
export function getTotalScores(
  r: Ratings,
  config: CompetitionConfig,
  currentMonth: string,
): { all: Record<string, TotalScore>; settled: Record<string, TotalScore> } {
  const score = (matches: Ratings["rated"]) =>
    scoreMonths(config.first_month, currentMonth, matches.map(toRated), r.result, config);
  const settled = r.rated.filter((m) => !disputeDeadline(m, r.result.rules.disputeHours, r.now));
  const all = score(r.rated);
  return { all, settled: settled.length === r.rated.length ? all : score(settled) };
}

/**
 * The prize points a match gave `me`, one of its players, or will give once it's confirmed. Players see only their own.
 * Null when there is nothing to show: not their match, prizes hidden or not started, or a match that doesn't count.
 */
export async function getMyMatchPoints(
  me: Me | null,
  m: PublicMatch,
): Promise<(MatchPoints & { state: "earned" | "pending" | "ifConfirmed" }) | null> {
  if (me?.status !== "active" || (me.id !== m.a && me.id !== m.b)) return null;
  const [r, config, visible] = await Promise.all([getRatings(), getCompetitionConfig(), canSeeCompetition(me)]);
  const month = monthOf(m.playedOn);
  if (!visible || month < config.first_month) return null;
  const counted = r.rated.some((x) => x.id === m.id);
  if (!counted && m.status !== "pending") return null;
  // An unconfirmed match is scored together with my other unconfirmed ones, or the same points would be promised twice.
  const rated = new Set(r.rated.map((x) => x.id));
  const open = counted ? [] : (await getOpenMatchesFor(me.id)).filter((x) => x.status === "pending" && !rated.has(x.id));
  const scores = scoreMonth(month, [...r.rated, ...open].map(toRated), r.result, rulesFor(month, config));
  const points = matchPoints(scores[me.id], m.id);
  if (!points) return null;
  const disputable = !!disputeDeadline(m, r.result.rules.disputeHours, r.now);
  return { ...points, state: !counted ? "ifConfirmed" : disputable ? "pending" : "earned" };
}

/**
 * What the next match against each opponent would give `me` ("Who to play", and a player's profile). Null when it
 * doesn't concern them: logged out, or before the first month (admins get a preview of that month).
 */
export async function getNextMatchPoints(
  me: Me | null,
  opponentId?: string,
): Promise<{ weekBonus: number; opponents: NextMatchPoints[]; byId: Record<string, PublicPlayer> } | null> {
  if (me?.status !== "active" || !(await canSeeCompetition(me))) return null;
  const [r, config, open] = await Promise.all([getRatings(), getCompetitionConfig(), getOpenMatchesFor(me.id)]);
  const month = activeMonth(r.today, config);
  if (month !== monthOf(r.today) && !isAdmin(me)) return null;
  // The same opponents as on the log page.
  const opponents = r.players.filter(
    (p) => p.id !== me.id && p.status === "active" && p.registered && !p.mergedInto && (!opponentId || p.id === opponentId),
  );
  // Matches still waiting to be confirmed count as played, or the same points would be promised twice.
  const rated = new Set(r.rated.map((m) => m.id));
  const matches = [...r.rated, ...open.filter((m) => m.status === "pending" && !rated.has(m.id))].map(toRated);
  const day = month === monthOf(r.today) ? r.today : monthStart(month);
  const lastPlayed = (id: string) => r.result.players[id]?.lastPlayed ?? "";
  const next = nextMatchPoints(me.id, opponents.map((p) => p.id), day, matches, r.result, rulesFor(month, config));
  // Most points first; among equals, those who played most recently.
  next.opponents.sort((x, y) => y.win - x.win || y.loss - x.loss || lastPlayed(y.opponentId).localeCompare(lastPlayed(x.opponentId)));
  return { ...next, byId: r.byId };
}

// ------------------------------------------------------------------ Prize Store

/* eslint-disable @typescript-eslint/no-explicit-any */
const toPrizeItem = (r: any): PrizeItem => ({
  id: r.id,
  nameEn: r.name_en,
  nameHe: r.name_he,
  descriptionEn: r.description_en ?? "",
  descriptionHe: r.description_he ?? "",
  costIls: r.cost_ils,
  pointsCost: r.points_cost,
  monthlyLimit: r.monthly_limit,
  perUserMonthLimit: r.per_user_month_limit,
  perUserYearLimit: r.per_user_year_limit,
  perUserLifetimeLimit: r.per_user_lifetime_limit,
  pausedMonth: r.paused_month,
  archived: r.archived,
  sortOrder: r.sort_order,
  imagePath: r.image_path,
  imageVersion: r.image_version,
  imageUrl: prizeImageUrl(r.image_path, r.image_version),
});

const toRedemption = (r: any, byId: Record<string, PublicPlayer>): PrizeRedemption => ({
  id: r.id,
  prizeId: r.prize_id,
  playerId: liveId(byId, r.player_id),
  month: r.month,
  year: r.year,
  pointsCost: r.points_cost,
  costIls: r.cost_ils,
  prizeNameEn: r.prize_name_en,
  prizeNameHe: r.prize_name_he,
  status: r.status as PrizeRedemptionStatus,
  redeemedAt: r.redeemed_at,
  handledBy: r.handled_by ? liveId(byId, r.handled_by) : null,
  handledAt: r.handled_at,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export async function getPrizes(includeArchived = false): Promise<PrizeItem[]> {
  let q = db().from("prizes").select("*").order("sort_order").order("created_at");
  if (!includeArchived) q = q.eq("archived", false);
  const { data, error } = await q;
  if (error) throw new Error(`prizes: ${error.message}`);
  return (data ?? []).map(toPrizeItem);
}

export async function getRedemptions(
  byId: Record<string, PublicPlayer>,
  filter?: { month?: string; year?: number; playerIds?: string[] },
): Promise<PrizeRedemption[]> {
  let q = db().from("prize_redemptions").select("*").order("redeemed_at", { ascending: false });
  if (filter?.month) q = q.eq("month", filter.month);
  if (filter?.year !== undefined) q = q.eq("year", filter.year);
  if (filter?.playerIds?.length) q = q.in("player_id", filter.playerIds);
  const { data, error } = await q;
  if (error) throw new Error(`prize_redemptions: ${error.message}`);
  return (data ?? []).map((row) => toRedemption(row, byId));
}

/** One of `playerId`'s own redemptions, for its voucher. Null when it doesn't exist or belongs to someone else. */
export async function getMyVoucher(
  byId: Record<string, PublicPlayer>,
  playerId: string,
  redemptionId: string,
): Promise<{ redemption: PrizeRedemption; player: PublicPlayer; imageUrl: string | null } | null> {
  if (!z.string().uuid().safeParse(redemptionId).success) return null;
  const { data, error } = await db()
    .from("prize_redemptions")
    .select("*, prizes(image_path, image_version)")
    .eq("id", redemptionId)
    .in("player_id", mergedIdsFor(byId, playerId))
    .maybeSingle();
  if (error) throw new Error(`prize_redemptions: ${error.message}`);
  const redemption = data && toRedemption(data, byId);
  const player = redemption && byId[redemption.playerId];
  if (!player) return null;
  return { redemption, player, imageUrl: prizeImageUrl(data.prizes.image_path, data.prizes.image_version) };
}

/** All player IDs (including merged ones) that resolve to `livePlayerId`. */
export function mergedIdsFor(byId: Record<string, PublicPlayer>, livePlayerId: string): string[] {
  const target = liveId(byId, livePlayerId);
  const ids = Object.keys(byId).filter((id) => liveId(byId, id) === target);
  return ids.length ? ids : [target];
}

export interface PrizeStoreData {
  today: string;
  currentMonth: string;
  year: number;
  prizes: PrizeItem[];
  budgetUsed: number;
  budgetRemaining: number;
  monthlyUsed: Record<string, number>;
  earnedPoints: number;
  spentPoints: number;
  /** What can be spent now. */
  balance: number;
  /** Not spent yet, pending points included. */
  totalPoints: number;
  /** The part of totalPoints from matches that can still be disputed. */
  pendingPoints: number;
  thisMonthScore: Score | null;
  isStaff: boolean;
  userMonthUsed: Record<string, number>;
  userYearUsed: Record<string, number>;
  userLifetimeUsed: Record<string, number>;
  myRedemptions: PrizeRedemption[];
  byId: Record<string, PublicPlayer>;
}

export async function getPrizeStoreData(config: CompetitionConfig, me: Me | null): Promise<PrizeStoreData> {
  const today = clubToday();
  const currentMonth = monthOf(today);
  const year = Number(currentMonth.slice(0, 4));
  const [r, prizes] = await Promise.all([getRatings(), getPrizes(false)]);

  const myIds = me ? mergedIdsFor(r.byId, me.id) : [];
  const [monthRedemptions, myAllRedemptions] = await Promise.all([
    getRedemptions(r.byId, { month: currentMonth }),
    myIds.length ? getRedemptions(r.byId, { playerIds: myIds }) : Promise.resolve([]),
  ]);

  const activeMonthRedemptions = monthRedemptions.filter((x) => x.status !== "cancelled");
  const budgetUsed = activeMonthRedemptions.reduce((sum, x) => sum + x.costIls, 0);
  const budgetRemaining = Math.max(0, config.monthly_budget_ils - budgetUsed);

  const monthlyUsed: Record<string, number> = {};
  for (const x of activeMonthRedemptions) {
    monthlyUsed[x.prizeId] = (monthlyUsed[x.prizeId] ?? 0) + 1;
  }

  const isStaff = !!me && !!r.byId[liveId(r.byId, me.id)]?.clubStaff;

  const { all: totals, settled } = getTotalScores(r, config, currentMonth);
  const meLiveId = me ? liveId(r.byId, me.id) : null;
  const myTotal = meLiveId ? totals[meLiveId] : undefined;
  const thisMonthScore = myTotal?.months[currentMonth] ?? null;

  const activeMyRedemptions = myAllRedemptions.filter((x) => x.status !== "cancelled");
  const activeMyYearRedemptions = activeMyRedemptions.filter((x) => x.year === year);
  const mine = pointBalance(meLiveId ?? "", totals, settled, myAllRedemptions);

  const userMonthUsed: Record<string, number> = {};
  for (const x of activeMyYearRedemptions) {
    if (x.month === currentMonth) userMonthUsed[x.prizeId] = (userMonthUsed[x.prizeId] ?? 0) + 1;
  }
  const userYearUsed: Record<string, number> = {};
  for (const x of activeMyYearRedemptions) {
    userYearUsed[x.prizeId] = (userYearUsed[x.prizeId] ?? 0) + 1;
  }
  const userLifetimeUsed: Record<string, number> = {};
  for (const x of activeMyRedemptions) {
    userLifetimeUsed[x.prizeId] = (userLifetimeUsed[x.prizeId] ?? 0) + 1;
  }

  return {
    today,
    currentMonth,
    year,
    prizes,
    budgetUsed,
    budgetRemaining,
    monthlyUsed,
    earnedPoints: mine.earned,
    spentPoints: mine.spent,
    balance: mine.available,
    totalPoints: mine.total,
    pendingPoints: mine.total - mine.available,
    thisMonthScore,
    isStaff,
    userMonthUsed,
    userYearUsed,
    userLifetimeUsed,
    myRedemptions: myAllRedemptions,
    byId: r.byId,
  };
}

/**
 * Every player's points, for Admin → Prizes → Player points. Without points or prizes, only active players who have logged in
 * (most of the imported roster never has).
 */
export async function getPlayerBalances(config: CompetitionConfig): Promise<{ player: PublicPlayer; balance: PointBalance }[]> {
  const r = await getRatings();
  const redemptions = await getRedemptions(r.byId);
  const { all, settled } = getTotalScores(r, config, monthOf(r.today));
  return r.players
    .filter((p) => !p.mergedInto)
    .map((player) => ({ player, balance: pointBalance(player.id, all, settled, redemptions) }))
    .filter(({ player, balance: b }) => (player.status === "active" && player.registered) || b.earned > 0 || b.spent > 0);
}

/** One player's points and all their redemptions, newest first. Null when there is no such player. */
export async function getPlayerBalance(
  config: CompetitionConfig,
  id: string,
): Promise<{ player: PublicPlayer; balance: PointBalance; redemptions: PrizeRedemption[] } | null> {
  const r = await getRatings();
  const player = r.byId[liveId(r.byId, id)];
  if (!player) return null;
  const redemptions = await getRedemptions(r.byId, { playerIds: mergedIdsFor(r.byId, player.id) });
  const { all, settled } = getTotalScores(r, config, monthOf(r.today));
  return { player, balance: pointBalance(player.id, all, settled, redemptions), redemptions };
}
