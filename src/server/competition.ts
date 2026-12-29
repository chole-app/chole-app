import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { redirect } from "next/navigation";
import {
  COMPETITION_NUMBER_KEYS,
  type CompetitionConfig,
  type CompetitionRules,

  type Standing,
  type Winner,
  scoreMonth,
  standings,
} from "@/lib/competition";
import { monthEnd, monthOf, monthStart, prevMonth } from "@/lib/dates";
import { getMe, type Me } from "./auth";
import { db } from "./db";
import { getRatings, type PublicPlayer, type Ratings, toRated } from "./queries";

export const COMPETITION_TAG = "competition";

const COLUMNS = ["visible", "first_month", "excluded_players", ...COMPETITION_NUMBER_KEYS].join(", ");

export async function readCompetitionConfig(): Promise<CompetitionConfig> {
  const { data, error } = await db().from("competition_settings").select(COLUMNS).single();
  if (error) throw new Error(`competition_settings: ${error.message}`);
  return data as unknown as CompetitionConfig;
}

/**
 * Cached for long, because every page's static shell reads it (the navigation). Every change in
 * Admin → Competition, and the admin "Refresh ratings" button, call updateTag('competition').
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

// ------------------------------------------------------------------ draws

export interface CompetitionDraw {
  month: string;
  rules: CompetitionRules;
  table: Standing[];
  winners: Winner[];
  drawnAt: string;
}

/** A merged player's rows belong to the player they were merged into. */
const liveId = (byId: Record<string, PublicPlayer>, id: string): string => {
  let p = byId[id];
  while (p?.mergedInto && byId[p.mergedInto]) p = byId[p.mergedInto];
  return p?.id ?? id;
};

/** Every drawn month, oldest first. One row a month. */
export async function getDraws(byId: Record<string, PublicPlayer>): Promise<CompetitionDraw[]> {
  const { data, error } = await db()
    .from("competition_draws")
    .select("month, config, standings, winners, drawn_at")
    .order("month");
  if (error) throw new Error(`competition_draws: ${error.message}`);
  return (data ?? []).map((d) => ({
    month: d.month,
    rules: d.config as CompetitionRules,
    table: (d.standings as Standing[]).map((s) => ({ ...s, playerId: liveId(byId, s.playerId) })),
    winners: (d.winners as Winner[]).map((w) => ({ ...w, playerId: liveId(byId, w.playerId) })),
    drawnAt: d.drawn_at,
  }));
}

/** Players who got the membership in the `rest_months` months before `month`. */
function restingIn(month: string, draws: CompetitionDraw[], restMonths: number): Set<string> {
  let from = month;
  for (let i = 0; i < restMonths; i++) from = prevMonth(from);
  return new Set(
    draws
      .filter((d) => d.month >= from && d.month < month)
      .flatMap((d) => d.winners.filter((w) => w.prize === "membership").map((w) => w.playerId)),
  );
}

/** Has this player already won a T-shirt in a month before `month`? */
export const hasShirt = (draws: CompetitionDraw[], playerId: string, month: string) =>
  draws.some((d) => d.month < month && d.winners.some((w) => w.playerId === playerId && w.prize === "shirt"));

export interface CompetitionMonth {
  month: string;
  /** The rules the month was (or is being) played with. */
  rules: CompetitionRules;
  table: Standing[];
  draw: CompetitionDraw | null;
}

/** A month's table: as it was at the draw, or computed now from the matches. */
export function buildMonth(month: string, r: Ratings, config: CompetitionConfig, draws: CompetitionDraw[]): CompetitionMonth {
  const draw = draws.find((d) => d.month === month) ?? null;
  if (draw) return { month, rules: draw.rules, table: draw.table, draw };
  const staff = new Set(config.excluded_players.map((id) => liveId(r.byId, id)));
  const eligible = new Map(
    r.players
      .filter((p) => p.status === "active" && !p.mergedInto && !staff.has(p.id))
      .map((p) => [p.id, p.displayName]),
  );
  const scores = scoreMonth(month, r.rated.map(toRated), r.result, config);
  return { month, rules: config, table: standings(scores, config, eligible, restingIn(month, draws, config.rest_months)), draw: null };
}

export async function getCompetitionMonth(month: string, config: CompetitionConfig) {
  const r = await getRatings();
  const draws = await getDraws(r.byId);
  return { ...buildMonth(month, r, config, draws), draws, byId: r.byId, today: r.today };
}

/** The oldest finished month that has no draw yet, or null. Draws go in order: each one decides who rests next. */
export function nextUndrawn(config: CompetitionConfig, draws: CompetitionDraw[], today: string): string | null {
  const drawn = new Set(draws.map((d) => d.month));
  let found: string | null = null;
  for (let m = prevMonth(monthOf(today)); m >= config.first_month; m = prevMonth(m)) if (!drawn.has(m)) found = m;
  return found;
}

/** Matches of the month nobody has confirmed or resolved yet: they don't count in the draw. */
export async function openMatchesIn(month: string): Promise<number> {
  const { count, error } = await db()
    .from("matches")
    .select("id", { count: "exact", head: true })
    .in("status", ["pending", "disputed"])
    .gte("played_on", monthStart(month))
    .lte("played_on", monthEnd(month));
  if (error) throw new Error(`matches: ${error.message}`);
  return count ?? 0;
}

