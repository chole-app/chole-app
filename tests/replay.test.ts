import { describe, expect, it } from "vitest";
import { toRating, toRd } from "@/lib/rating/glicko2";
import {
  confirmHoursFor,
  countsNow,
  formatOf,
  glickoAsOf,
  preview,
  replay,
  withNow,
  type ReplayPlayer,
} from "@/lib/rating/replay";
import { hasLegacyData, loadLegacy, loadSimulated, mk } from "./helpers";

const TODAY = "2026-12-16";

describe.skipIf(!hasLegacyData)("replay vs the Python simulation (Day-1 ladder)", () => {
  const { roster, rated } = loadLegacy();
  // The simulation used the original cutoff of 5 rated matches.
  // The simulation predates format weights: every match counted the same.
  const result = replay([...roster], rated, { provisionalMatches: 5, bo5WeightPct: 100, bo7WeightPct: 100, startingRd: 350 });
  const players: ReplayPlayer[] = [...roster].map((id) => ({ id, name: id, status: "active" }));
  const ladder = withNow(result, players, TODAY);
  const byId = Object.fromEntries(ladder.map((e) => [e.id, e]));

  it("uses the same 35 players and 159 rated matches", () => {
    expect(roster.size).toBe(35);
    expect(rated.length).toBe(159);
  });

  it.each(loadSimulated())("$id matches the Python simulation", (sim) => {
    const e = byId[sim.id];
    expect(Math.round(e.rating)).toBe(sim.rating);
    expect(Math.round(e.rd)).toBe(sim.rd);
    expect(e.rated).toBe(sim.rated);
    expect(`${e.wins}-${e.losses}`).toBe(sim.record);
    const section = { established: "established", provisional: "provisional", inactive: "inactive", unplayed: "no matches" }[e.section];
    expect(section).toBe(sim.status);
  });

  it("puts Hillel, Ben and Dan at the top of the established section", () => {
    const top = ladder.filter((e) => e.section === "established").slice(0, 3).map((e) => e.id);
    expect(top).toEqual(["M14293", "M14323", "M14277"]);
  });
});

describe("replay determinism and history edits", () => {
  const ids = ["a", "b", "c", "d"];
  const ms = [
    mk("m1", "a", "b", "2026-01-01"),
    mk("m2", "b", "c", "2026-01-02"),
    mk("m3", "c", "d", "2026-01-03", false),
    mk("m4", "a", "c", "2026-01-04"),
    mk("m5", "d", "b", "2026-01-05"),
  ];

  it("gives the same result regardless of input order", () => {
    const x = replay(ids, ms);
    const y = replay(ids, [...ms].reverse());
    expect(y).toEqual(x);
  });

  it("voiding a match equals replaying without it (no drift)", () => {
    const voided = replay(ids, ms.filter((m) => m.id !== "m2"));
    const fresh = replay(ids, [ms[0], ms[2], ms[3], ms[4]]);
    expect(voided).toEqual(fresh);
  });

  it("orders same-day matches by created_at, then id", () => {
    const early = mk("z", "a", "b", "2026-01-01", true, "2026-01-01T10:00:00Z");
    const late = mk("y", "a", "b", "2026-01-01", false, "2026-01-01T11:00:00Z");
    const r = replay(["a", "b"], [late, early]);
    expect(r.players.a.history.map((h) => h.matchId)).toEqual(["z", "y"]);
  });

  it("records per-match deltas and W-L, games and streaks", () => {
    const r = replay(ids, ms);
    expect(r.deltas.m1.aAfter).toBeGreaterThan(r.deltas.m1.aBefore);
    expect(r.players.a).toMatchObject({ wins: 2, losses: 0, rated: 2, gamesWon: 6, gamesLost: 2, streak: 2 });
    expect(r.players.c.streak).toBe(-3); // lost m2, m3, m4
  });
});

describe("peak only counts once established", () => {
  it("is null for the first 4 matches and tracks from the 5th", () => {
    const ms = [1, 2, 3, 4, 5, 6].map((i) => mk(`m${i}`, "a", "b", `2026-01-0${i}`));
    const after4 = replay(["a", "b"], ms.slice(0, 4), { provisionalMatches: 5 });
    expect(after4.players.a.peak).toBeNull();
    const after6 = replay(["a", "b"], ms, { provisionalMatches: 5 });
    const ratings = after6.players.a.history.map((h) => h.ratingAfter);
    expect(after6.players.a.peak).toBe(Math.max(...ratings.slice(4)));
    // the early +250-style jumps can't set the peak
    expect(after6.players.a.peak).toBeLessThanOrEqual(Math.max(...ratings));
  });
});

describe("provisional cutoff is the club setting", () => {
  const ms = [1, 2, 3].map((i) => mk(`m${i}`, "a", "b", `2026-01-0${i}`));
  const players: ReplayPlayer[] = ["a", "b"].map((id) => ({ id, name: id, status: "active" }));
  it("defaults to 3: ranked and peak tracked from the 3rd rated match", () => {
    const r = replay(["a", "b"], ms);
    expect(r.rules).toEqual({
      provisionalMatches: 3,
      inactiveAfterDays: 60,
      bo5WeightPct: 120,
      bo7WeightPct: 140,
      startingRating: 1500,
      startingRd: 200,
      confirmHoursLoser: 4,
      confirmHoursWinner: 2,
      disputeHours: 48,
    });
    expect(r.players.a.peak).toBe(r.players.a.history[2].ratingAfter);
    expect(withNow(r, players, "2026-01-04").map((e) => e.section)).toEqual(["established", "established"]);
    expect(withNow(replay(["a", "b"], ms.slice(0, 2)), players, "2026-01-04").every((e) => e.section === "provisional")).toBe(true);
  });
  it("follows a different value", () => {
    const r = replay(["a", "b"], ms, { provisionalMatches: 4 });
    expect(r.players.a.peak).toBeNull();
    expect(withNow(r, players, "2026-01-04").every((e) => e.section === "provisional")).toBe(true);
  });
});

describe("withNow", () => {
  const players: ReplayPlayer[] = [
    { id: "a", name: "Alpha", status: "active" },
    { id: "b", name: "Bravo", status: "active" },
    { id: "c", name: "Charlie", status: "deactivated" },
    { id: "n", name: "Newbie", status: "active" },
  ];
  const ms = [1, 2, 3, 4, 5].map((i) => mk(`m${i}`, "a", "b", `2026-03-0${i}`, i % 2 === 1));

  it("flips players to inactive after 60 days with no DB write", () => {
    const r = replay(["a", "b", "c", "n"], ms);
    expect(withNow(r, players, "2026-05-04").find((e) => e.id === "a")?.section).toBe("established");
    expect(withNow(r, players, "2026-05-05").find((e) => e.id === "a")?.section).toBe("inactive");
  });

  it("uses the club's inactive-after days", () => {
    const r = replay(["a", "b", "c", "n"], ms, { inactiveAfterDays: 30 });
    expect(withNow(r, players, "2026-04-04").find((e) => e.id === "a")?.section).toBe("established");
    expect(withNow(r, players, "2026-04-05").find((e) => e.id === "a")?.section).toBe("inactive");
  });

  it("grows RD with idle days but never changes the rating", () => {
    const r = replay(["a", "b", "c", "n"], ms);
    const soon = withNow(r, players, "2026-03-06").find((e) => e.id === "a")!;
    const later = withNow(r, players, "2026-09-06").find((e) => e.id === "a")!;
    expect(later.rd).toBeGreaterThan(soon.rd);
    expect(later.rating).toBe(soon.rating);
  });

  it("hides deactivated players without changing anyone else's ratings", () => {
    const withC = [...ms, mk("mc", "c", "a", "2026-03-06")];
    const r = replay(["a", "b", "c", "n"], withC);
    const ladder = withNow(r, players, "2026-03-07");
    expect(ladder.map((e) => e.id)).not.toContain("c");
    const allActive = withNow(r, players.map((p) => ({ ...p, status: "active" as const })), "2026-03-07");
    const a1 = ladder.find((e) => e.id === "a")!.rating;
    const a2 = allActive.find((e) => e.id === "a")!.rating;
    expect(a1).toBe(a2);
  });

  it("orders sections established, provisional, inactive, unplayed and ranks only established", () => {
    const r = replay(["a", "b", "c", "n"], ms);
    const ladder = withNow(r, players, "2026-03-10");
    expect(ladder.map((e) => [e.id, e.section, e.rank])).toEqual([
      ["a", "established", 1],
      ["b", "established", 2],
      ["n", "unplayed", null],
    ]);
  });

  it("breaks rating ties by matches played, then name", () => {
    const r = replay(["x", "y"], []);
    const ladder = withNow(
      r,
      [
        { id: "y", name: "Yael", status: "active" },
        { id: "x", name: "Avi", status: "active" },
      ],
      TODAY,
    );
    expect(ladder.map((e) => e.name)).toEqual(["Avi", "Yael"]);
  });
});

describe("preview (What-If)", () => {
  it("shows a bigger gain for beating a stronger player than a weaker one", () => {
    const ms = [1, 2, 3, 4, 5, 6].map((i) => mk(`m${i}`, "strong", "weak", `2026-01-0${i}`));
    const r = replay(["strong", "weak", "mid"], [...ms, mk("x", "mid", "weak", "2026-01-07")]);
    const vsStrong = preview(r, "mid", "strong", "2026-01-08");
    const vsWeak = preview(r, "mid", "weak", "2026-01-08");
    expect(vsStrong.win.self).toBeGreaterThan(vsWeak.win.self);
    expect(vsStrong.loss.self).toBeLessThan(0);
    expect(vsStrong.win.opponent).toBeLessThan(0);
  });
});

describe("countsNow (overdue pending counts immediately)", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  it("counts confirmed and overdue pending, not future pending or other statuses", () => {
    expect(countsNow({ status: "confirmed", autoConfirmAt: null }, now)).toBe(true);
    expect(countsNow({ status: "pending", autoConfirmAt: "2026-12-16T11:59:59Z" }, now)).toBe(true);
    expect(countsNow({ status: "pending", autoConfirmAt: "2026-12-16T12:00:01Z" }, now)).toBe(false);
    for (const status of ["disputed", "voided", "cancelled"])
      expect(countsNow({ status, autoConfirmAt: "2026-01-01T00:00:00Z" }, now)).toBe(false);
  });
});

it("toRating of the initial state is 1500", () => {
  expect(toRating({ mu: 0, phi: 2, sigma: 0.06 })).toBe(1500);
});

describe("longer formats count more", () => {
  const at = (setsA: number, setsB: number) => ({ id: "m", playerA: "a", playerB: "b", setsA, setsB, playedOn: "2026-01-01", createdAt: "2026-01-01T12:00:00.000Z" });
  const gain = (setsA: number, setsB: number, rules = {}) => {
    const r = replay(["a", "b"], [at(setsA, setsB)], rules);
    return { a: r.players.a.history[0].ratingAfter - 1500, b: r.players.b.history[0].ratingAfter - 1500 };
  };
  it("reads the format from the winner's sets", () => {
    expect([formatOf(2, 0), formatOf(1, 2), formatOf(3, 2), formatOf(0, 3), formatOf(4, 3), formatOf(2, 4)]).toEqual([3, 3, 5, 5, 7, 7]);
  });
  it("best of 7 > best of 5 > best of 3, and the score inside a format doesn't matter", () => {
    const bo3 = gain(2, 0), bo5 = gain(3, 0), bo7 = gain(4, 0);
    expect(bo5.a).toBeGreaterThan(bo3.a);
    expect(bo7.a).toBeGreaterThan(bo5.a);
    expect(bo7.b).toBeLessThan(bo5.b);
    expect(gain(3, 2)).toEqual(bo5);
  });
  it("weights of 100% count every format the same", () => {
    const even = { bo5WeightPct: 100, bo7WeightPct: 100 };
    expect(gain(3, 0, even)).toEqual(gain(2, 0, even));
    expect(gain(4, 0, even)).toEqual(gain(2, 0, even));
  });
  it("preview follows the format", () => {
    const r = replay(["a", "b"], []);
    const [p3, p5, p7] = ([3, 5, 7] as const).map((f) => preview(r, "a", "b", "2026-01-01", f));
    expect(p5.win.self).toBeGreaterThan(p3.win.self);
    expect(p7.win.self).toBeGreaterThan(p5.win.self);
    expect(p7.loss.self).toBeLessThan(p5.loss.self);
    expect(p5.win.self).toBeCloseTo(gain(3, 0).a, 6);
  });
});

describe("starting rating is the club setting", () => {
  it("shifts every rating by the same amount and keeps the order", () => {
    const ms = [mk("m1", "a", "b", "2026-01-01"), mk("m2", "b", "c", "2026-01-02"), mk("m3", "a", "c", "2026-01-03")];
    const base = replay(["a", "b", "c", "d"], ms);
    const up = replay(["a", "b", "c", "d"], ms, { startingRating: 1200 });
    for (const id of ["a", "b", "c", "d"]) {
      expect(toRating(up.players[id].glicko)).toBeCloseTo(toRating(base.players[id].glicko) - 300, 6);
    }
    expect(toRating(up.players.d.glicko)).toBeCloseTo(1200, 6);
    expect(up.deltas.m1.aAfter - up.deltas.m1.aBefore).toBeCloseTo(base.deltas.m1.aAfter - base.deltas.m1.aBefore, 6);
  });
});

describe("starting RD is the club setting", () => {
  const ms = [mk("m1", "a", "b", "2026-01-01")];
  it("a lower value makes first matches move ratings less", () => {
    const gain = (startingRd: number) => {
      const d = replay(["a", "b"], ms, { startingRd }).deltas.m1;
      return d.aAfter - d.aBefore;
    };
    expect(gain(200)).toBeCloseTo(replay(["a", "b"], ms).deltas.m1.aAfter - 1500, 6);
    expect(gain(250)).toBeLessThan(gain(350));
    expect(gain(200)).toBeLessThan(gain(250));
  });
  it("leaves the idle-time ceiling at 350", () => {
    const r = replay(["a", "b", "c"], ms, { startingRd: 200 });
    expect(toRd(r.players.c.glicko)).toBeCloseTo(200, 6);
    expect(toRd(glickoAsOf(r.players.a, "2126-01-01"))).toBeCloseTo(350, 6);
  });
});

describe("confirmHoursFor", () => {
  it("defaults to 4 hours when the receiver lost and 2 hours when the receiver won", () => {
    expect(confirmHoursFor(3, 1)).toBe(4);
    expect(confirmHoursFor(1, 3)).toBe(2);
  });

  it("uses the configured club rules", () => {
    const custom = { confirmHoursLoser: 12, confirmHoursWinner: 6 };
    expect(confirmHoursFor(3, 2, custom)).toBe(12);
    expect(confirmHoursFor(2, 3, custom)).toBe(6);
  });
});
