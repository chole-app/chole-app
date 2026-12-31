import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMPETITION_NUMBER_KEYS, COMPETITION_NUMBERS, ILS_PER_POINT, pointsFor } from "@/lib/competition";
import { dbAvailable, sqlRollback as psql } from "./psql";

// The competition's tables and server code against the local Supabase stack.

const enabled = dbAvailable() && !!process.env.SUPABASE_SECRET_KEY;

describe.skipIf(!enabled)("competition against local Supabase", async () => {
  const { db } = await import("@/server/db");
  const { getMyVoucher, readCompetitionConfig } = await import("@/server/competition");

  const clean = () => {
    execFileSync("docker", [
      "exec",
      "supabase_db_chole-rank",
      "psql",
      "-U",
      "postgres",
      "-q",
      "-c",
      "delete from public.prize_redemptions where month like '2098-%'; delete from public.prizes where name_en like 'Test Prize%'; delete from public.players where email like 'test-prize-%@example.com';",
    ]);
  };
  beforeAll(clean); // also after a run that was cut short
  afterAll(clean);

  it("reads every setting, inside the ranges the admin form allows", async () => {
    const c = await readCompetitionConfig();
    for (const k of COMPETITION_NUMBER_KEYS) {
      expect(c[k]).toBeGreaterThanOrEqual(COMPETITION_NUMBERS[k].min);
      expect(c[k]).toBeLessThanOrEqual(COMPETITION_NUMBERS[k].max);
    }
    expect(typeof c.visible).toBe("boolean");
  });

  it("the database has the same defaults and bounds as the code", async () => {
    for (const k of COMPETITION_NUMBER_KEYS) {
      const { min, max, def } = COMPETITION_NUMBERS[k];
      const col = psql(`select column_default from information_schema.columns where table_name='competition_settings' and column_name='${k}';`);
      expect(col.trim()).toContain(String(def));
      for (const bad of [min - 1, max + 1]) {
        const { error } = await db().from("competition_settings").update({ [k]: bad }).eq("id", true);
        expect(error?.code, `${k}=${bad}`).toBe("23514");
      }
    }
  });

  it("a new value of a point reprices every prize like the admin form shows, and keeps finished months as they are", async () => {
    const { min, max, def } = ILS_PER_POINT;
    expect(psql("select column_default from information_schema.columns where column_name='ils_per_point';")).toContain(String(def));
    for (const bad of [0, max + 1]) {
      const { error } = await db().from("competition_settings").update({ ils_per_point: bad }).eq("id", true);
      expect(error?.code, String(bad)).toBe("23514");
    }
    for (const rate of [min, 0.13, def, 0.29, 0.4, max]) {
      const out = psql(`
        update public.competition_settings set month_rules = '{}', ils_per_point = 1;
        insert into public.prizes (name_en, name_he, cost_ils, points_cost) values ('Test Prize Rate', 'בדיקה', 1, 999), ('Test Prize Rate', 'בדיקה', 77, 999);
        update public.competition_settings set ils_per_point = ${rate};
        select 'price:' || cost_ils || '=' || points_cost from public.prizes;
        select 'months:' || month_rules::text from public.competition_settings;`);
      const prices = [...out.matchAll(/price:(\d+)=(\d+)/g)];
      expect(prices.length).toBeGreaterThanOrEqual(2);
      for (const [, ils, points] of prices) expect(Number(points), `₪${ils} at ${rate}`).toBe(pointsFor(Number(ils), rate));
      expect(out).toContain("months:{}");
    }
  });

  it("keeps the old scoring values for finished months and the current one, once, when one changes", () => {
    const out = psql(`
      update public.competition_settings set first_month = to_char((now() at time zone 'Asia/Jerusalem') - interval '2 months', 'YYYY-MM'), week_points = 5, month_rules = '{}';
      update public.competition_settings set month_rules = '{}';
      update public.competition_settings set monthly_budget_ils = 299;
      select 'budget:' || (select count(*) from jsonb_object_keys(month_rules)) from public.competition_settings;
      update public.competition_settings set week_points = 6;
      update public.competition_settings set week_points = 7;
      select 'months:' || count(*) || ' kept:' || string_agg(distinct e.value->>'week_points', ',') || ' fields:' || min((select count(*) from jsonb_object_keys(e.value)))
        || ' current:' || bool_or(e.key = to_char(now() at time zone 'Asia/Jerusalem', 'YYYY-MM'))
        from public.competition_settings s, jsonb_each(s.month_rules) e;`);
    expect(out).toContain("budget:0");
    expect(out).toContain(`months:3 kept:5 fields:${COMPETITION_NUMBER_KEYS.length - 1} current:true`);
    const before = psql(`
      update public.competition_settings set first_month = to_char((now() at time zone 'Asia/Jerusalem') + interval '1 month', 'YYYY-MM'), week_points = 5;
      update public.competition_settings set month_rules = '{}';
      update public.competition_settings set week_points = 6;
      select 'before:' || month_rules::text from public.competition_settings;`);
    expect(before).toContain("before:{}");
  });

  it("keeps competition tables closed to the public keys", () => {
    for (const role of ["anon", "authenticated"])
      for (const table of ["competition_settings", "prizes", "prize_redemptions", "club_details"])
        expect(psql(`select has_table_privilege('${role}', 'public.${table}', 'select');`)).toMatch(/^f/);
  });

  it("closes redeeming to club staff, and only to them", async () => {
    const id = randomUUID();
    expect((await db().from("players").insert({ id, display_name: "Prize Staff", email: `test-prize-${id}@example.com`, club_staff: true })).error).toBeNull();
    const { data: soda } = await db()
      .from("prizes")
      .insert({ name_en: "Test Prize Staff", name_he: "בדיקה צוות", cost_ils: 10, sort_order: 995 })
      .select("id")
      .single();
    const redeem = () =>
      db().rpc("redeem_prize", { p_player_id: id, p_prize_id: soda!.id, p_month: "2098-11", p_year: 2098, p_earned_points: 5000, p_merged_player_ids: [id] });
    expect((await redeem()).error?.message).toBe("not_allowed");
    await db().from("players").update({ club_staff: false }).eq("id", id);
    expect((await redeem()).error).toBeNull();
  });

  it("counts what was spent in earlier years, because points never expire", async () => {
    const id = randomUUID();
    expect((await db().from("players").insert({ id, display_name: "Prize Tester", email: `test-prize-${id}@example.com`, status: "active" })).error).toBeNull();
    const { data: soda } = await db()
      .from("prizes")
      .insert({ name_en: "Test Prize Water", name_he: "בדיקה מים", cost_ils: 10, per_user_year_limit: 1, sort_order: 996 })
      .select("id, points_cost")
      .single();
    const cost = soda!.points_cost;
    const redeem = (p_year: number, p_earned_points: number) =>
      db().rpc("redeem_prize", { p_player_id: id, p_prize_id: soda!.id, p_month: `2098-0${p_year - 2090}`, p_year, p_earned_points, p_merged_player_ids: [id] });
    expect((await redeem(2098, 2 * cost - 1)).error).toBeNull();
    // Next year: the limit per year starts again, the points already spent don't come back.
    expect((await redeem(2099, 2 * cost - 1)).error?.message).toBe("insufficient_points");
    expect((await redeem(2099, 2 * cost)).error).toBeNull();
  });

  it("limits how often one player redeems a prize in a month, merged profiles included, and frees it on cancellation", async () => {
    const [p, pOld, other] = [randomUUID(), randomUUID(), randomUUID()];
    const player = (id: string, merged_into: string | null = null) => ({ id, display_name: "Prize Tester", email: `test-prize-${id}@example.com`, status: "active", merged_into });
    expect((await db().from("players").insert([player(p), player(other)])).error).toBeNull();
    expect((await db().from("players").insert(player(pOld, p))).error).toBeNull();
    const { data: soda, error } = await db()
      .from("prizes")
      .insert({ name_en: "Test Prize Soda", name_he: "בדיקה סודה", cost_ils: 10, per_user_month_limit: 1, sort_order: 997 })
      .select("id")
      .single();
    expect(error).toBeNull();
    const redeem = (id: string, month: string, ids = [id]) =>
      db().rpc("redeem_prize", { p_player_id: id, p_prize_id: soda!.id, p_month: month, p_year: 2098, p_earned_points: 5000, p_merged_player_ids: ids });

    expect((await redeem(pOld, "2098-07")).error).toBeNull();
    expect((await redeem(p, "2098-07", [p, pOld])).error?.message).toBe("user_month_limit");
    expect((await redeem(other, "2098-07")).error).toBeNull();
    const next = await redeem(p, "2098-08", [p, pOld]);
    expect(next.error).toBeNull();
    expect((await redeem(p, "2098-08", [p, pOld])).error?.message).toBe("user_month_limit");
    await db().from("prize_redemptions").update({ status: "cancelled" }).eq("id", next.data);
    expect((await redeem(p, "2098-08", [p, pOld])).error).toBeNull();
  });

  it("opens a voucher only for its own player, merged profiles included", async () => {
    const [p, pOld, other] = [randomUUID(), randomUUID(), randomUUID()];
    const player = (id: string, merged_into: string | null = null) => ({ id, display_name: "Prize Tester", email: `test-prize-${id}@example.com`, status: "active", merged_into });
    expect((await db().from("players").insert([player(p), player(other)])).error).toBeNull();
    expect((await db().from("players").insert(player(pOld, p))).error).toBeNull();
    const { data: soda } = await db()
      .from("prizes")
      .insert({ name_en: "Test Prize Voucher", name_he: "בדיקה שובר", cost_ils: 10, sort_order: 996 })
      .select("id")
      .single();
    const { data: id, error } = await db().rpc("redeem_prize", { p_player_id: pOld, p_prize_id: soda!.id, p_month: "2098-10", p_year: 2098, p_earned_points: 5000, p_merged_player_ids: [pOld] });
    expect(error).toBeNull();
    const byId = Object.fromEntries([[p, null], [pOld, p], [other, null]].map(([x, mergedInto]) => [x, { id: x, mergedInto }])) as unknown as Parameters<typeof getMyVoucher>[0];

    const mine = await getMyVoucher(byId, p, id);
    expect(mine?.redemption).toMatchObject({ id, playerId: p, status: "pending", prizeNameHe: "בדיקה שובר" });
    expect(mine?.player.id).toBe(p);
    expect(await getMyVoucher(byId, other, id)).toBeNull();
    expect(await getMyVoucher(byId, p, randomUUID())).toBeNull();
    expect(await getMyVoucher(byId, p, "not-an-id")).toBeNull();
  });

  it("enforces prize store budget, stock, per-user limits, merged accounts, and cancellation refunds via redeem_prize", async () => {
    const p1 = randomUUID();
    const p1Old = randomUUID();
    expect(
      (await db().from("players").insert([
        { id: p1, display_name: "Prize Tester", email: `test-prize-${p1}@example.com`, status: "active" },
        { id: p1Old, display_name: "Prize Tester Old", email: `test-prize-${p1Old}@example.com`, status: "active", merged_into: p1 },
      ])).error,
    ).toBeNull();

    const { data: drink, error: e1 } = await db()
      .from("prizes")
      .insert({
        name_en: "Test Prize Drink",
        name_he: "בדיקה משקה",
        cost_ils: 200,
        monthly_limit: 2,
        per_user_year_limit: 1,
        per_user_lifetime_limit: null,
        sort_order: 999,
      })
      .select("id, points_cost")
      .single();
    expect(e1).toBeNull();

    const { data: shirt, error: e2 } = await db()
      .from("prizes")
      .insert({
        name_en: "Test Prize Shirt",
        name_he: "בדיקה חולצה",
        cost_ils: 150,
        monthly_limit: 5,
        per_user_year_limit: null,
        per_user_lifetime_limit: 1,
        sort_order: 998,
      })
      .select("id")
      .single();
    expect(e2).toBeNull();

    // The points price always follows the shekel value
    const { ils_per_point } = await readCompetitionConfig();
    const { data: prices } = await db().from("prizes").select("cost_ils, points_cost");
    for (const p of prices!) expect(p.points_cost).toBe(pointsFor(p.cost_ils, ils_per_point));

    // Insufficient points
    const lowPts = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: drink!.id,
      p_month: "2098-04",
      p_year: 2098,
      p_earned_points: drink!.points_cost - 1,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(lowPts.error?.message).toBe("insufficient_points");

    // Successful redemption (200 ILS of 300 ILS default budget)
    const ok1 = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: drink!.id,
      p_month: "2098-04",
      p_year: 2098,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(ok1.error).toBeNull();
    expect(typeof ok1.data).toBe("string");

    // Yearly limit hit (even if redeemed via merged account)
    const yrLim = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: drink!.id,
      p_month: "2098-05",
      p_year: 2098,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(yrLim.error?.message).toBe("user_year_limit");

    // Monthly budget cap hit (200 + 150 > 300)
    const overBudget = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: shirt!.id,
      p_month: "2098-04",
      p_year: 2098,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(overBudget.error?.message).toBe("budget_exhausted");

    // Cancel the first redemption -> restores budget, stock, and points
    const cancel = await db()
      .from("prize_redemptions")
      .update({ status: "cancelled" })
      .eq("id", ok1.data)
      .eq("status", "pending");
    expect(cancel.error).toBeNull();

    // Now shirt succeeds in 2098-04
    const ok2 = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: shirt!.id,
      p_month: "2098-04",
      p_year: 2098,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(ok2.error).toBeNull();

    // Lifetime limit hit in a different year
    const lifeLim = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: shirt!.id,
      p_month: "2098-06",
      p_year: 2099,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(lifeLim.error?.message).toBe("user_lifetime_limit");

    // Paused for month
    await db().from("prizes").update({ paused_month: "2098-04" }).eq("id", drink!.id);
    const paused = await db().rpc("redeem_prize", {
      p_player_id: p1,
      p_prize_id: drink!.id,
      p_month: "2098-04",
      p_year: 2098,
      p_earned_points: 5000,
      p_merged_player_ids: [p1, p1Old],
    });
    expect(paused.error?.message).toBe("prize_unavailable");
  });
});
