"use server";

import { randomInt } from "node:crypto";
import { updateTag } from "next/cache";
import {
  COMPETITION_NUMBER_KEYS,
  COMPETITION_NUMBERS,
  type CompetitionNumber,
  type CompetitionRules,
  defaultPrize,
  type DrawNo,
  pickWinners,
  type Prize,
  PRIZES,
  type Winner,
} from "@/lib/competition";
import { isIsoMonth } from "@/lib/dates";
import { audit } from "../audit";
import { ActionError, type ActionResult, type Me, requireAdmin, run } from "../auth";
import { buildMonth, COMPETITION_TAG, getDraws, hasShirt, nextUndrawn, readCompetitionConfig } from "../competition";
import { db } from "../db";
import { getRatings } from "../queries";

async function save(me: Me, column: string, value: unknown) {
  const { data: before } = await db().from("competition_settings").select(column).maybeSingle();
  const { error } = await db().from("competition_settings").update({ [column]: value }).eq("id", true);
  if (error) throw new Error(error.message);
  await audit(me, `competition.${column}`, "system", null, before, { [column]: value });
  updateTag(COMPETITION_TAG);
}

export async function adminSetCompetitionNumber(key: CompetitionNumber, n: number): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!COMPETITION_NUMBER_KEYS.includes(key)) throw new ActionError("not_allowed");
    const { min, max } = COMPETITION_NUMBERS[key];
    if (!Number.isInteger(n) || n < min || n > max) throw new ActionError("invalid_number");
    await save(me, key, n);
    return undefined;
  });
}

/** Show the competition (the tab and its pages) to everyone, or only to admins. */
export async function adminSetCompetitionVisible(visible: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    await save(me, "visible", visible === true);
    return undefined;
  });
}

export async function adminSetCompetitionFirstMonth(month: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (typeof month !== "string" || !isIsoMonth(month) || !month.startsWith("20")) throw new ActionError("invalid_month");
    await save(me, "first_month", month);
    return undefined;
  });
}

/** Club staff: doesn't compete, but matches against them count. */
export async function adminSetCompetitionStaff(playerId: string, staff: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const { data } = await db().from("players").select("id").eq("id", playerId).maybeSingle();
    if (!data) throw new ActionError("not_allowed");
    const others = (await readCompetitionConfig()).excluded_players.filter((id) => id !== playerId);
    await save(me, "excluded_players", staff ? [...others, playerId] : others);
    return undefined;
  });
}

/** Runs a finished month's three draws and keeps its table. Once per month: the row's key refuses a second one. */
export async function adminDrawCompetition(month: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const [config, r] = await Promise.all([readCompetitionConfig(), getRatings()]);
    const draws = await getDraws(r.byId);
    if (month !== nextUndrawn(config, draws, r.today)) throw new ActionError("already_updated");
    const { table } = buildMonth(month, r, config, draws);
    const winners: Winner[] = pickWinners(table, (n) => randomInt(n)).map((w) => ({
      ...w,
      prize: defaultPrize(w.draw, hasShirt(draws, w.playerId, month)),
    }));
    const rules = Object.fromEntries(COMPETITION_NUMBER_KEYS.map((k) => [k, config[k]])) as CompetitionRules;
    const { error } = await db()
      .from("competition_draws")
      .insert({ month, config: rules, standings: table, winners, drawn_by: me.id });
    if (error?.code === "23505") throw new ActionError("already_updated");
    if (error) throw new Error(error.message);
    await audit(me, "competition.draw", "system", null, null, { month, winners });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

/** What a winner actually gets: no membership to discount, or already has a T-shirt. */
export async function adminSetCompetitionPrize(month: string, draw: DrawNo, prize: Prize): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!PRIZES.includes(prize)) throw new ActionError("not_allowed");
    const { data } = await db().from("competition_draws").select("winners").eq("month", month).maybeSingle();
    const winners = (data?.winners ?? []) as Winner[];
    const before = winners.find((w) => w.draw === draw);
    if (!before) throw new ActionError("not_allowed");
    const { error } = await db()
      .from("competition_draws")
      .update({ winners: winners.map((w) => (w.draw === draw ? { ...w, prize } : w)) })
      .eq("month", month);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize", "system", null, { month, draw, prize: before.prize }, { month, draw, prize });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}
