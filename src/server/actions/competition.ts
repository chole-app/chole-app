"use server";

import { updateTag } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import {
  COMPETITION_NUMBER_KEYS,
  COMPETITION_NUMBERS,
  type CompetitionNumber,
  isIlsPerPoint,
  spendablePoints,
} from "@/lib/competition";
import { clubToday, isIsoMonth, monthOf } from "@/lib/dates";
import { audit } from "../audit";
import { ActionError, type ActionResult, type Me, requireAdmin, requirePlayer, run } from "../auth";
import { COMPETITION_TAG, getTotalScores, mergedIdsFor, readCompetitionConfig } from "../competition";
import { db, prizeImagePath } from "../db";
import { notify } from "../email";
import { adminIds } from "../push";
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

/** What one point is worth in shekels. The database reprices every prize in the same transaction. */
export async function adminSetIlsPerPoint(n: number): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (typeof n !== "number" || !isIlsPerPoint(n)) throw new ActionError("invalid_number");
    await save(me, "ils_per_point", n);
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

// ------------------------------------------------------------------ Prize Store

const REDEEM_ERRORS = new Set([
  "prize_unavailable",
  "out_of_stock",
  "user_month_limit",
  "user_year_limit",
  "user_lifetime_limit",
  "insufficient_points",
  "not_allowed",
]);

export async function redeemPrize(prizeId: string): Promise<ActionResult<{ redemptionId: string }>> {
  return run(async () => {
    const me = await requirePlayer();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("prize_unavailable");

    const [config, r] = await Promise.all([readCompetitionConfig(), getRatings()]);
    const currentMonth = monthOf(clubToday());
    if (!config.visible && me.role !== "admin") throw new ActionError("not_allowed");
    if (currentMonth < config.first_month) throw new ActionError("not_allowed");

    const myIds = mergedIdsFor(r.byId, me.id);
    if (config.excluded_players.some((id) => myIds.includes(id))) throw new ActionError("not_allowed");

    const year = Number(currentMonth.slice(0, 4));
    const { all, settled } = getTotalScores(r, config, currentMonth);

    const { data, error } = await db().rpc("redeem_prize", {
      p_player_id: me.id,
      p_prize_id: prizeId,
      p_month: currentMonth,
      p_year: year,
      p_earned_points: spendablePoints(me.id, all, settled),
      p_merged_player_ids: myIds,
    });
    if (error) {
      // Players are never told about the budget: for them the prize is sold out this month.
      if (error.message === "budget_exhausted") throw new ActionError("out_of_stock");
      const code = REDEEM_ERRORS.has(error.message) ? error.message : null;
      if (code) throw new ActionError(code);
      throw new Error(error.message);
    }
    const redemptionId = String(data);
    await audit(me, "competition.redeem", "player", me.id, null, { prizeId, month: currentMonth, redemptionId });
    updateTag(COMPETITION_TAG);
    after(async () => {
      const [admins, { data: x }] = await Promise.all([
        adminIds(),
        db().from("prize_redemptions").select("prize_name_en, prize_name_he").eq("id", redemptionId).maybeSingle(),
      ]);
      if (!x) return;
      const prize = { displayName: x.prize_name_en as string, displayNameHe: x.prize_name_he as string };
      await notify(
        admins.filter((a) => a !== me.id),
        (t, name) => ({
          title: t.push.prizeRedeemed(name(me), name(prize)),
          body: t.push.prizeRedeemedBody,
          url: "/admin/prizes?show=redemptions",
        }),
      );
    });
    return { redemptionId };
  });
}

const prizeInputSchema = z.object({
  nameEn: z.string().trim().min(1).max(120),
  nameHe: z.string().trim().min(1).max(120),
  descriptionEn: z.string().trim().max(400).default(""),
  descriptionHe: z.string().trim().max(400).default(""),
  costIls: z.number().int().min(1).max(100000),
  monthlyLimit: z.number().int().min(0).max(10000).nullable(),
  perUserMonthLimit: z.number().int().min(1).max(1000).nullable(),
  perUserYearLimit: z.number().int().min(1).max(1000).nullable(),
  perUserLifetimeLimit: z.number().int().min(1).max(1000).nullable(),
  sortOrder: z.number().int().min(-10000).max(10000).default(0),
});

export type PrizeInput = z.infer<typeof prizeInputSchema>;

function parsePrizeInput(input: PrizeInput) {
  const parsed = prizeInputSchema.safeParse(input);
  if (!parsed.success) throw new ActionError("invalid_number");
  const v = parsed.data;
  return {
    name_en: v.nameEn,
    name_he: v.nameHe,
    description_en: v.descriptionEn,
    description_he: v.descriptionHe,
    cost_ils: v.costIls,
    monthly_limit: v.monthlyLimit,
    per_user_month_limit: v.perUserMonthLimit,
    per_user_year_limit: v.perUserYearLimit,
    per_user_lifetime_limit: v.perUserLifetimeLimit,
    sort_order: v.sortOrder,
  };
}

export async function adminCreatePrize(input: PrizeInput): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const me = await requireAdmin();
    const row = parsePrizeInput(input);
    const { data, error } = await db().from("prizes").insert(row).select("id").single();
    if (error || !data) throw new Error(error?.message ?? "create prize failed");
    await audit(me, "competition.prize_create", "system", null, null, { id: data.id, ...row });
    updateTag(COMPETITION_TAG);
    return { id: data.id as string };
  });
}

export async function adminUpdatePrize(id: string, input: PrizeInput): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(id).success) throw new ActionError("not_allowed");
    const row = parsePrizeInput(input);
    const { data: before } = await db().from("prizes").select("*").eq("id", id).maybeSingle();
    if (!before) throw new ActionError("not_allowed");
    const { error } = await db().from("prizes").update(row).eq("id", id);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize_update", "system", null, before, { id, ...row });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

export async function adminSetPrizePausedForMonth(prizeId: string, activeThisMonth: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("not_allowed");
    const paused_month = activeThisMonth ? null : monthOf(clubToday());
    const { error } = await db().from("prizes").update({ paused_month }).eq("id", prizeId);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize_active", "system", null, null, { prizeId, activeThisMonth, paused_month });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

export async function adminArchivePrize(prizeId: string, archived: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("not_allowed");
    const { error } = await db().from("prizes").update({ archived }).eq("id", prizeId);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize_archive", "system", null, null, { prizeId, archived });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

export async function adminSignPrizeImageUpload(prizeId: string): Promise<ActionResult<{ uploadUrl: string; path: string }>> {
  return run(async () => {
    await requireAdmin();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("not_allowed");
    const { data: exists } = await db().from("prizes").select("id").eq("id", prizeId).maybeSingle();
    if (!exists) throw new ActionError("not_allowed");
    const path = prizeImagePath(prizeId);
    const { data, error } = await db().storage.from("prizes").createSignedUploadUrl(path, { upsert: true });
    if (error || !data) throw new Error(error?.message ?? "no signed url");
    return { uploadUrl: data.signedUrl, path };
  });
}

export async function adminCommitPrizeImage(prizeId: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("not_allowed");
    const { data: prize } = await db().from("prizes").select("id, image_version").eq("id", prizeId).maybeSingle();
    if (!prize) throw new ActionError("not_allowed");
    const path = prizeImagePath(prizeId);
    const { data: list } = await db().storage.from("prizes").list("", { search: path });
    if (!list?.some((f) => f.name === path)) throw new ActionError("upload_missing");
    const nextVersion = (prize.image_version ?? 0) + 1;
    const { error } = await db().from("prizes").update({ image_path: path, image_version: nextVersion }).eq("id", prizeId);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize_image", "system", null, null, { prizeId, path, imageVersion: nextVersion });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

export async function adminRemovePrizeImage(prizeId: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(prizeId).success) throw new ActionError("not_allowed");
    const { data: prize } = await db().from("prizes").select("id, image_path, image_version").eq("id", prizeId).maybeSingle();
    if (!prize) throw new ActionError("not_allowed");
    if (prize.image_path) await db().storage.from("prizes").remove([prize.image_path]);
    const nextVersion = (prize.image_version ?? 0) + 1;
    const { error } = await db().from("prizes").update({ image_path: null, image_version: nextVersion }).eq("id", prizeId);
    if (error) throw new Error(error.message);
    await audit(me, "competition.prize_image_remove", "system", null, null, { prizeId });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}

export async function adminHandleRedemption(
  redemptionId: string,
  nextStatus: "delivered" | "cancelled",
): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    if (!z.string().uuid().safeParse(redemptionId).success) throw new ActionError("not_allowed");
    if (nextStatus !== "delivered" && nextStatus !== "cancelled") throw new ActionError("not_allowed");
    const { data, error } = await db()
      .from("prize_redemptions")
      .update({ status: nextStatus, handled_by: me.id, handled_at: new Date().toISOString() })
      .eq("id", redemptionId)
      .eq("status", "pending")
      .select("id, player_id, prize_id, month, points_cost")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new ActionError("already_updated");
    await audit(me, `competition.redemption_${nextStatus}`, "player", data.player_id, { status: "pending" }, {
      redemptionId,
      status: nextStatus,
      prizeId: data.prize_id,
      month: data.month,
    });
    updateTag(COMPETITION_TAG);
    return undefined;
  });
}
