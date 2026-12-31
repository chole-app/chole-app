import { describe, expect, it } from "vitest";
import { daySummary, type DayMatch } from "@/lib/rating/day";

const m = (id: string, a: string, b: string, aWins: boolean, counted = true): DayMatch => ({
  id,
  a,
  b,
  setsA: aWins ? 3 : 1,
  setsB: aWins ? 1 : 3,
  counted,
});
const d = (aBefore: number, aAfter: number, bBefore: number, bAfter: number) => ({ aBefore, aAfter, bBefore, bAfter });

describe("daySummary", () => {
  it("is empty without matches", () => {
    expect(daySummary([], {})).toEqual({ rows: [], biggestGain: null, upset: null, mostMatches: null });
  });

  it("builds the day's table, gain, upset and most matches", () => {
    const s = daySummary(
      [m("1", "x", "y", true), m("2", "x", "z", false), m("3", "y", "z", true), m("4", "z", "x", true, false)],
      {
        "1": d(1500, 1520, 1700, 1680), // x beats y, 200 higher: the upset
        "2": d(1520, 1505, 1400, 1415),
        "3": d(1680, 1690, 1415, 1405),
      },
    );
    expect(s.rows).toEqual([
      { playerId: "z", matches: 3, wins: 2, losses: 1, delta: 5, pending: 1 },
      { playerId: "x", matches: 3, wins: 1, losses: 2, delta: 5, pending: 1 },
      { playerId: "y", matches: 2, wins: 1, losses: 1, delta: -10, pending: 0 },
    ]);
    expect(s.biggestGain).toEqual({ playerId: "z", value: 5 });
    expect(s.upset).toEqual({ matchId: "1", winnerId: "x", loserId: "y", gap: 200 });
    expect(s.mostMatches).toEqual({ playerId: "z", value: 3 }); // ties on matches: more wins first
  });

  it("pending-only day: results in the table, no rating awards yet", () => {
    const s = daySummary([m("1", "x", "y", true, false)], {});
    expect(s.rows[0]).toEqual({ playerId: "x", matches: 1, wins: 1, losses: 0, delta: null, pending: 1 });
    expect(s.biggestGain).toBeNull();
    expect(s.upset).toBeNull();
    expect(s.mostMatches).toBeNull(); // needs 2 matches
  });

  it("ignores fractional upset gaps that round to +0", () => {
    const s = daySummary([m("1", "x", "y", true)], { "1": d(1499.6, 1510, 1500, 1489.6) });
    expect(s.upset).toBeNull();
  });

  it("keeps club staff in the table but gives the awards to the next in line", () => {
    const ms = [m("1", "x", "y", true), m("2", "x", "z", true), m("3", "z", "y", true)];
    const deltas = { "1": d(1500, 1520, 1700, 1680), "2": d(1520, 1530, 1550, 1540), "3": d(1540, 1555, 1680, 1665) };
    const s = daySummary(ms, deltas, new Set(["x"]));
    expect(s.rows.map((r) => r.playerId)).toContain("x");
    expect(s.biggestGain?.playerId).toBe("z");
    expect(s.upset?.winnerId).toBe("z");
    expect(s.mostMatches?.playerId).toBe("z");
  });
});
