import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMPETITION_NUMBER_KEYS, COMPETITION_NUMBERS, DEFAULT_COMPETITION_RULES } from "@/lib/competition";
import { replay } from "@/lib/rating/replay";
import type { PublicPlayer, Ratings } from "@/server/queries";
import { dbAvailable, sqlRollback as psql } from "./psql";

// The competition's tables and server code against the local Supabase stack.

const enabled = dbAvailable() && !!process.env.SUPABASE_SECRET_KEY;
const MONTH = "2098-01"; // far from any real month

describe.skipIf(!enabled)("competition against local Supabase", async () => {
  const { db } = await import("@/server/db");
  const { buildMonth, getDraws, hasShirt, nextUndrawn, readCompetitionConfig } = await import("@/server/competition");

  // The app's own role can't delete draws, so the test's row is removed as the database owner.
  const clean = () => {
    execFileSync("docker", ["exec", "supabase_db_chole-rank", "psql", "-U", "postgres", "-q", "-c", "delete from public.competition_draws where month like '2098-%'"]);
  };
  beforeAll(clean); // also after a run that was cut short
  afterAll(clean);

  const player = (id: string, patch: Partial<PublicPlayer> = {}): PublicPlayer => ({
    id, displayName: id, displayNameHe: null, avatarUrl: null, status: "active", registered: true, mergedInto: null, ...patch,
  });
  const winner = (playerId: string, prize: string) => ({ draw: 1, playerId, place: 1, points: 9, prize });

  it("reads every setting, inside the ranges the admin form allows", async () => {
    const c = await readCompetitionConfig();
    for (const k of COMPETITION_NUMBER_KEYS) {
      expect(c[k]).toBeGreaterThanOrEqual(COMPETITION_NUMBERS[k].min);
      expect(c[k]).toBeLessThanOrEqual(COMPETITION_NUMBERS[k].max);
    }
    expect(typeof c.visible).toBe("boolean");
    expect(Array.isArray(c.excluded_players)).toBe(true);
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

  it("refuses a second draw of the same month, and drawn months keep their table", async () => {
    const a = randomUUID();
    const b = randomUUID();
    const row = { month: MONTH, config: DEFAULT_COMPETITION_RULES, standings: [{ playerId: a, points: 9, place: 1, draw: 1, opponents: 1, wins: 1, weeks: [], resting: false }], winners: [winner(a, "membership")] };
    expect((await db().from("competition_draws").insert(row)).error).toBeNull();
    expect((await db().from("competition_draws").insert(row)).error?.code).toBe("23505");

    // `a` was merged into `b`: the win follows.
    const players = [player(a, { mergedInto: b }), player(b), player("c"), player("staff")];
    const byId = Object.fromEntries(players.map((p) => [p.id, p]));
    const draws = await getDraws(byId);
    const drawn = draws.find((d) => d.month === MONTH)!;
    expect(drawn.winners[0].playerId).toBe(b);

    const m = (id: string, x: string, y: string, d: string) => ({
      id, a: x, b: y, bestOf: 5 as const, setsA: 3, setsB: 1, games: null, status: "confirmed" as const, confirmSource: null,
      playedOn: d, createdAt: `${d}T12:00:00Z`, submittedBy: null, autoConfirmAt: null, confirmedAt: null, cancelledAt: null, disputedAt: null,
    });
    const rated = [m("1", b, "c", "2098-02-01"), m("2", b, "staff", "2098-02-02"), m("3", b, "c", "2098-03-01")];
    const ids = players.map((p) => p.id);
    const r = {
      players, byId, rated, today: "2098-03-05", now: new Date(),
      result: replay(ids, rated.map((x) => ({ ...x, playerA: x.a, playerB: x.b }))),
    } as Ratings;
    const config = { ...DEFAULT_COMPETITION_RULES, visible: false, first_month: MONTH, excluded_players: ["staff"] };

    expect(buildMonth(MONTH, r, config, draws).table[0]).toMatchObject({ playerId: b, points: 9 });
    // February: b leads but won January's membership; staff is not in the table, though the match counted.
    const feb = buildMonth("2098-02", r, config, draws).table;
    expect(feb.map((s) => [s.playerId, s.draw])).toEqual([["c", 1], [b, 2]]);
    expect(feb[1]).toMatchObject({ resting: true, points: 8 + 8 + 2 });
    // March: one month later, back in draw 1.
    expect(buildMonth("2098-03", r, config, draws).table[0]).toMatchObject({ playerId: b, draw: 1, resting: false });

    expect(nextUndrawn(config, draws, "2098-03-05")).toBe("2098-02");
    expect(nextUndrawn(config, draws, "2098-02-28")).toBeNull();
    expect(hasShirt([{ ...drawn, winners: [{ ...drawn.winners[0], prize: "shirt" }] }], b, "2098-02")).toBe(true);
    expect(hasShirt(draws, b, "2098-02")).toBe(false);
  });

  it("keeps both tables closed to the public keys", () => {
    for (const role of ["anon", "authenticated"])
      for (const table of ["competition_settings", "competition_draws"])
        expect(psql(`select has_table_privilege('${role}', 'public.${table}', 'select');`)).toMatch(/^f/);
  });
});
