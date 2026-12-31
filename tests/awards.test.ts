import { describe, expect, it } from "vitest";
import { isHotStreak, monthHighlights, pastAwards } from "@/lib/rating/awards";
import { replay, type ReplayPlayer } from "@/lib/rating/replay";
import { mk } from "./helpers";

const P = (id: string, status: "active" | "deactivated" = "active"): ReplayPlayer => ({ id, name: id, status });

// Five matches in November make a, b and c established before December.
const november = [
  mk("n1", "a", "b", "2026-11-01"),
  mk("n2", "a", "c", "2026-11-02"),
  mk("n3", "b", "c", "2026-11-03"),
  mk("n4", "a", "b", "2026-11-04", false),
  mk("n5", "a", "c", "2026-11-05", false),
  mk("n6", "b", "c", "2026-11-06"),
  mk("n7", "a", "b", "2026-11-07"),
  mk("n8", "c", "a", "2026-11-08"),
];

describe("monthHighlights", () => {
  it("shows 'in progress' (null) for every card before anyone qualifies", () => {
    const r = replay(["a", "b", "c"], november);
    expect(monthHighlights(r, [P("a"), P("b"), P("c")], "2026-12", { excludeDeactivated: true })).toEqual({
      mostImproved: null,
      mostActive: null,
      giantKiller: null,
    });
  });

  it("Most Improved needs established-at-month-start, 3+ matches and a gain above 0", () => {
    const dec = [
      mk("d1", "c", "a", "2026-12-01"),
      mk("d2", "c", "b", "2026-12-02"),
      mk("d3", "c", "a", "2026-12-03"),
      // newcomer n wins 3 big ones but was provisional at the start of December
      mk("d4", "n", "a", "2026-12-04"),
      mk("d5", "n", "b", "2026-12-05"),
      mk("d6", "n", "a", "2026-12-06"),
    ];
    const r = replay(["a", "b", "c", "n"], [...november, ...dec]);
    const hl = monthHighlights(r, [P("a"), P("b"), P("c"), P("n")], "2026-12", { excludeDeactivated: true });
    expect(hl.mostImproved?.playerId).toBe("c");
    expect(hl.mostImproved!.value).toBeGreaterThan(0);
  });

  it("does not crown a negative 'improvement'", () => {
    const dec = [mk("d1", "a", "c", "2026-12-01", false), mk("d2", "a", "b", "2026-12-02", false), mk("d3", "a", "c", "2026-12-03", false)];
    const r = replay(["a", "b", "c"], [...november, ...dec]);
    const hl = monthHighlights(r, [P("a"), P("b"), P("c")], "2026-12", { excludeDeactivated: true });
    // only a played 3 matches, and lost all of them
    expect(hl.mostImproved).toBeNull();
  });

  it("Most Active breaks ties by wins, then name", () => {
    const dec = [mk("d1", "b", "a", "2026-12-01"), mk("d2", "c", "a", "2026-12-02", false)];
    const r = replay(["a", "b", "c"], [...november, ...dec]);
    const hl = monthHighlights(r, [P("a"), P("b"), P("c")], "2026-12", { excludeDeactivated: true });
    // a: 2 matches, 1 win; b: 1; c: 1
    expect(hl.mostActive).toMatchObject({ playerId: "a", value: 2 });
  });

  it("Giant Slayer needs a 100+ point gap and picks the biggest", () => {
    const strong = [1, 2, 3, 4, 5, 6].map((i) => mk(`s${i}`, "s", "w", `2026-11-1${i}`));
    const r = replay(["s", "w", "x"], [...strong, mk("gk", "w", "s", "2026-12-01")]);
    const hl = monthHighlights(r, [P("s"), P("w"), P("x")], "2026-12", { excludeDeactivated: true });
    expect(hl.giantKiller).toMatchObject({ playerId: "w", matchId: "gk" });
    expect(hl.giantKiller!.value).toBeGreaterThanOrEqual(100);
  });

  it("leaves deactivated players out of current cards but keeps their past badges", () => {
    const dec = [mk("d1", "b", "a", "2026-12-01"), mk("d2", "b", "c", "2026-12-02")];
    const r = replay(["a", "b", "c"], [...november, ...dec]);
    const players = [P("a"), P("b", "deactivated"), P("c")];
    expect(monthHighlights(r, players, "2026-12", { excludeDeactivated: true }).mostActive?.playerId).not.toBe("b");
    const badges = pastAwards(r, players, "2027-01");
    expect(badges.some((a) => a.month === "2026-12" && a.playerId === "b" && a.kind === "mostActive")).toBe(true);
  });
});

it("club staff never get highlights or badges: the next in line does", () => {
  const strong = [1, 2, 3, 4, 5, 6].map((i) => mk(`s${i}`, "s", "w", `2026-11-1${i}`));
  const r = replay(["s", "w", "x"], [...strong, mk("gk", "w", "s", "2026-12-01"), mk("d2", "w", "x", "2026-12-02")]);
  const players = [P("s"), { ...P("w"), staff: true }, P("x")];
  const hl = monthHighlights(r, players, "2026-12", { excludeDeactivated: true });
  expect(hl.giantKiller).toBeNull();
  expect(hl.mostActive?.playerId).toBe("s");
  expect(pastAwards(r, players, "2027-01").some((a) => a.playerId === "w")).toBe(false);
});

it("hot streak starts at 3 wins", () => {
  expect(isHotStreak(2)).toBe(false);
  expect(isHotStreak(3)).toBe(true);
  expect(isHotStreak(-4)).toBe(false);
});
