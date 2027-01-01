import { describe, expect, it } from "vitest";
import {
  activeMonth,
  type CompetitionRules,
  DEFAULT_COMPETITION_RULES,
  evaluatePrize,
  isIlsPerPoint,
  matchPoints,
  nextMatchPoints,
  pointBalance,
  pointsFor,
  type PrizeRedemption,
  type Score,
  scoreMonth,
  scoreMonths,
  spendablePoints,
} from "@/lib/competition";
import { type RatedMatch, replay } from "@/lib/rating/replay";
import { mk } from "./helpers";

const IDS = ["me", "a", "b", "c", "d", "strong", "x", "y"];
const rules = DEFAULT_COMPETITION_RULES;
const score = (ms: RatedMatch[], r: CompetitionRules = rules, month = "2027-02") => scoreMonth(month, ms, replay(IDS, ms), r);
const kinds = (s: Score, week: number, i: number) => s.weeks.find((w) => w.week === week)!.matches[i].parts.map((p) => p.kind);

/** January: `strong` and `me` both get ranked, with `strong` far above. */
const january = [1, 2, 3, 4].flatMap((d) => [mk(`s${d}`, "strong", "x", `2027-01-0${d}`), mk(`m${d}`, "y", "me", `2027-01-0${d}`)]);

describe("scoreMonth", () => {
  const at = (d: number, o: string, won = true) => mk(`${String(d).padStart(2, "0")}${o}${won}`, "me", o, `2027-02-${String(d).padStart(2, "0")}`, won);
  const points = (s: Score) => s.weeks.map((w) => w.matches.map((m) => m.points));

  it("gives points for the week and for each different opponent, win or lose", () => {
    const s = score([at(1, "a"), at(2, "b", false), at(8, "a")]);
    // The first match ever: 2 more.
    expect(points(s.me)).toEqual([[4, 4], [2]]);
    expect(kinds(s.me, 0, 0)).toEqual(["weekFirst", "everFirst"]);
    expect(kinds(s.me, 1, 0)).toEqual(["weekFirst"]);
    expect(s.me.points).toBe(4 + 4 + 4 + 4 + 2);
    expect(s.b.points).toBe(4 + 4);
    expect(s.me).toMatchObject({ opponents: 2, wins: 2 });
  });

  it("counts each opponent once a week, in playing order, with no limit on opponents", () => {
    const s = score([at(5, "a"), at(1, "a"), at(2, "b"), at(3, "c"), at(4, "d"), at(6, "x")]);
    expect(points(s.me)).toEqual([[4, 4, 4, 4, 0, 4]]);
    expect(s.me.weeks[0].matches[4]).toMatchObject({ opponentId: "a", parts: [] });
  });

  it("weeks are days 1-7, 8-14, 15-21 and 22 to the end", () => {
    const s = score([7, 8, 14, 15, 21, 22, 28].map((d) => at(d, "a")));
    expect(s.me.weeks.map((w) => w.week)).toEqual([0, 1, 2, 3]);
    expect(points(s.me)).toEqual([[4], [2, 0], [2, 0], [2, 0]]);
    const jan = score([mk("1", "me", "a", "2027-01-22"), mk("2", "me", "a", "2027-01-31")], rules, "2027-01");
    expect(jan.me.weeks).toHaveLength(1);
  });

  it("knows who has met before, in earlier months too", () => {
    const s = score([mk("old", "a", "me", "2026-02-01"), at(1, "a"), at(2, "b")]);
    expect(points(s.me)).toEqual([[2, 4]]);
    expect(kinds(s.b, 0, 0)).toContain("everFirst");
  });

  it("gives more against someone rated above, and for beating them, every week", () => {
    const s = score([...january, at(1, "strong", false), at(2, "strong"), at(8, "strong"), at(15, "strong")]);
    expect(kinds(s.me, 0, 0)).toEqual(["weekFirst", "everFirst", "upset"]);
    // The same week again gives nothing, not even for a win.
    expect(points(s.me)).toEqual([[5, 0], [4], [4]]);
    expect(kinds(s.me, 1, 0)).toEqual(["weekFirst", "upset", "upsetWin"]);
    // The higher-rated player gets nothing more, winning or losing.
    expect(s.strong.weeks.flatMap((w) => w.matches.flatMap((m) => m.parts.map((p) => p.kind)))).toEqual(["weekFirst", "everFirst", "weekFirst", "weekFirst"]);
  });

  it("uses start-of-month ratings, needs a rank on both sides, and follows the gap setting", () => {
    expect(kinds(score([...january, mk("1", "a", "strong", "2027-02-01")]).a, 0, 0)).toEqual(["weekFirst", "everFirst"]);
    const far = score([...january, at(1, "strong")], { ...rules, upset_gap: 1000 });
    expect(kinds(far.me, 0, 0)).toEqual(["weekFirst", "everFirst"]);
  });

  it("follows changed settings", () => {
    const s = score([at(1, "a"), at(2, "b")], { ...rules, week_points: 0, first_ever_points: 0, week_opponent_points: 3 });
    expect(s.me.points).toBe(6);
    expect(kinds(s.me, 0, 0)).toEqual(["weekFirst"]);
  });
});

describe("scoreMonths and evaluatePrize", () => {
  it("sums points across months starting from the first one", () => {
    const ms = [
      mk("dec", "me", "a", "2026-12-15"), // before the first month: ignored
      mk("jan", "me", "a", "2027-01-10"), // the same
      mk("feb", "me", "a", "2027-02-10"),
      mk("mar1", "me", "b", "2027-03-05"),
      mk("mar2", "me", "a", "2027-03-06", false),
    ];
    const ys = scoreMonths("2027-02", "2027-03", ms, replay(IDS, ms), rules);
    // a isn't new: 4 + 2. Then b is, and a counts again: 4 + 4 + 2.
    expect(ys.me.points).toBe(6 + 10);
    expect(ys.me.opponents).toBe(2);
    expect(ys.me.wins).toBe(2);
    expect(Object.keys(ys.me.months)).toEqual(["2027-02", "2027-03"]);
  });

  it("points never expire: the total runs across years", () => {
    const ms = [mk("nov", "me", "a", "2027-11-10"), mk("jan", "me", "b", "2028-01-10"), mk("early", "me", "c", "2027-01-10")];
    const res = replay(IDS, ms);
    const total = scoreMonths("2027-02", "2028-01", ms, res, rules).me;
    expect(total.points).toBe(8 + 8);
    expect(Object.keys(total.months)).toEqual(["2027-11", "2028-01"]);
    expect(scoreMonths("2028-02", "2028-01", ms, res, rules)).toEqual({});
  });

  it("a finished month keeps the scoring values it had", () => {
    const ms = [mk("feb", "me", "a", "2027-02-10"), mk("mar", "me", "b", "2027-03-05")];
    const changed = { ...rules, week_points: 10 };
    const year = (c: typeof changed & { month_rules?: Record<string, Partial<CompetitionRules>> }) =>
      scoreMonths("2027-02", "2027-03", ms, replay(IDS, ms), c).me;
    expect(year(changed).months["2027-02"].points).toBe(14);
    const kept = year({ ...changed, month_rules: { "2027-02": rules } });
    expect(kept.months["2027-02"].points).toBe(8);
    expect(kept.months["2027-03"].points).toBe(14);
    expect(kept.points).toBe(22);
  });

  it("points from a match that can still be disputed can't be spent yet", () => {
    const old = mk("old", "me", "a", "2027-02-10");
    const recent = mk("recent", "me", "b", "2027-02-20");
    const ms = [old, recent];
    const year = (list: RatedMatch[]) => scoreMonths("2027-02", "2027-02", list, replay(IDS, ms), rules);
    expect(year(ms).me.points).toBe(16);
    expect(spendablePoints("me", year(ms), year([old]))).toBe(8);
    expect(spendablePoints("me", year(ms), year(ms))).toBe(16);
    expect(spendablePoints("me", year(ms), year([]))).toBe(0);
  });

  it("prices prizes from the value of a point, in whole agorot", () => {
    expect([10, 20, 50, 100, 160].map((ils) => pointsFor(ils, 0.2))).toEqual([50, 100, 250, 500, 800]);
    expect(pointsFor(1, 10)).toBe(1);
    for (const ok of [0.01, 0.07, 0.2, 0.29, 0.57, 1.15, 10]) expect(isIlsPerPoint(ok), String(ok)).toBe(true);
    for (const bad of [0, -0.2, 0.005, 0.125, 10.01, NaN, Infinity]) expect(isIlsPerPoint(bad), String(bad)).toBe(false);
  });

  it("evaluates prize availability against all limits", () => {
    const basePrize = {
      costIls: 50,
      pointsCost: 100,
      monthlyLimit: 2,
      perUserMonthLimit: null,
      perUserYearLimit: 1,
      perUserLifetimeLimit: null,
      pausedMonth: null,
      archived: false,
    };
    const baseCtx = {
      month: "2027-02",
      budgetRemaining: 100,
      monthlyUsed: 0,
      userMonthUsed: 0,
      userYearUsed: 0,
      userLifetimeUsed: 0,
      pending: 0,
      balance: 150,
      isStaff: false,
      loggedIn: true,
    };

    expect(evaluatePrize(basePrize, baseCtx)).toEqual({
      available: true,
      reason: null,
      remainingStock: 2,
      pointsNeeded: 0,
    });
    expect(evaluatePrize({ ...basePrize, pausedMonth: "2027-02" }, baseCtx).reason).toBe("paused");
    expect(evaluatePrize({ ...basePrize, perUserLifetimeLimit: 1 }, { ...baseCtx, userLifetimeUsed: 1 }).reason).toBe("lifetime_limit");
    expect(evaluatePrize(basePrize, { ...baseCtx, userYearUsed: 1 }).reason).toBe("year_limit");
    const monthly = { ...basePrize, perUserMonthLimit: 2, perUserYearLimit: null };
    expect(evaluatePrize(monthly, { ...baseCtx, userMonthUsed: 1, userYearUsed: 5 }).available).toBe(true);
    expect(evaluatePrize(monthly, { ...baseCtx, userMonthUsed: 2, userYearUsed: 5 }).reason).toBe("month_limit");
    expect(evaluatePrize(basePrize, { ...baseCtx, monthlyUsed: 2 }).reason).toBe("out_of_stock");
    // The budget is used up: players only learn that the prize is sold out.
    expect(evaluatePrize(basePrize, { ...baseCtx, budgetRemaining: 40 })).toMatchObject({ available: false, reason: "out_of_stock", remainingStock: 0 });
    expect(evaluatePrize(basePrize, { ...baseCtx, balance: 60 })).toMatchObject({
      available: false,
      reason: "insufficient_points",
      pointsNeeded: 40,
    });
    // Pending points count towards the progress, but can't be spent yet.
    expect(evaluatePrize(basePrize, { ...baseCtx, balance: 60, pending: 10 })).toMatchObject({ reason: "insufficient_points", pointsNeeded: 30 });
    expect(evaluatePrize(basePrize, { ...baseCtx, balance: 60, pending: 50 })).toMatchObject({ available: false, reason: "insufficient_points", pointsNeeded: 0 });
    expect(evaluatePrize(basePrize, { ...baseCtx, isStaff: true }).reason).toBe("staff");
    // Staff follow their progress like everyone until they have the points.
    expect(evaluatePrize(basePrize, { ...baseCtx, isStaff: true, balance: 60 })).toMatchObject({ reason: "insufficient_points", pointsNeeded: 40 });
    expect(evaluatePrize(basePrize, { ...baseCtx, loggedIn: false }).reason).toBe("logged_out");
  });
});

describe("matchPoints", () => {
  it("is what one match gave, with the week's points on the week's first match only", () => {
    const s = score([mk("1", "me", "a", "2027-02-01"), mk("2", "me", "b", "2027-02-02"), mk("3", "me", "a", "2027-02-03")]);
    expect(matchPoints(s.me, "1")).toMatchObject({ weekBonus: 4, total: 8 });
    expect(matchPoints(s.me, "2")).toMatchObject({ weekBonus: 0, total: 4 });
    expect(matchPoints(s.me, "3")).toEqual({ parts: [], weekBonus: 0, total: 0 });
    expect(["1", "2", "3"].reduce((sum, id) => sum + matchPoints(s.me, id)!.total, 0)).toBe(s.me.points);
    expect(matchPoints(s.b, "1")).toBeNull();
    expect(matchPoints(undefined, "1")).toBeNull();
  });
});

describe("pointBalance", () => {
  const total = (points: number) => ({ me: { playerId: "me", points, opponents: 0, wins: 0, months: {} } });
  const redemption = (playerId: string, pointsCost: number, status: PrizeRedemption["status"]) => ({ playerId, pointsCost, status }) as PrizeRedemption;

  it("is what was earned, minus points on hold and prizes that weren't cancelled", () => {
    const redeemed = [redemption("me", 40, "delivered"), redemption("me", 10, "pending"), redemption("me", 20, "cancelled"), redemption("a", 5, "delivered")];
    expect(pointBalance("me", total(96), total(88), redeemed)).toEqual({ earned: 96, held: 8, spent: 50, available: 38, total: 46 });
  });

  it("is never below 0, and all zeros for someone without points", () => {
    expect(pointBalance("me", total(30), total(30), [redemption("me", 40, "delivered")])).toEqual({ earned: 30, held: 0, spent: 40, available: 0, total: 0 });
    expect(pointBalance("a", total(30), total(30), [])).toEqual({ earned: 0, held: 0, spent: 0, available: 0, total: 0 });
  });
});

describe("nextMatchPoints", () => {
  const next = (ms: RatedMatch[], day: string, opps = ["a", "b", "strong"]) => nextMatchPoints("me", opps, day, ms, replay(IDS, ms), rules);

  it("says what each opponent is worth, and why", () => {
    const { weekBonus, opponents } = next([...january, mk("1", "me", "a", "2027-01-20"), mk("2", "x", "b", "2027-02-01")], "2027-02-02");
    expect(weekBonus).toBe(4);
    expect(opponents.map((o) => [o.opponentId, o.lastMet, o.loss, o.win])).toEqual([
      ["a", "beforeThisWeek", 2, 2],
      ["b", "never", 4, 4],
      ["strong", "never", 5, 6],
    ]);
  });

  it("gives nothing for the same opponent again, until the next week", () => {
    const ms = [...january, mk("1", "me", "a", "2027-02-01")];
    expect(next(ms, "2027-02-02").weekBonus).toBe(0);
    expect(next(ms, "2027-02-02").opponents[0]).toMatchObject({ lastMet: "thisWeek", loss: 0, win: 0 });
    expect(next(ms, "2027-02-08").opponents[0]).toMatchObject({ lastMet: "beforeThisWeek", loss: 2, win: 2 });
  });

  it("promises exactly what the match then gives", () => {
    const ms = [...january, mk("1", "me", "a", "2027-02-01"), mk("2", "strong", "me", "2027-02-01")];
    for (const day of ["2027-02-01", "2027-02-03", "2027-02-09"]) {
      const { weekBonus, opponents } = next(ms, day);
      const total = (list: RatedMatch[]) => scoreMonth("2027-02", list, replay(IDS, ms), rules).me.points;
      for (const o of opponents)
        for (const won of [true, false])
          expect(total([...ms, mk("9", "me", o.opponentId, day, won)]) - total(ms), `${o.opponentId} ${day} ${won}`).toBe((won ? o.win : o.loss) + weekBonus);
    }
  });
});

describe("activeMonth", () => {
  it("is the first month until the prizes start", () => {
    expect(activeMonth("2026-12-30", { first_month: "2027-01" })).toBe("2027-01");
    expect(activeMonth("2027-03-01", { first_month: "2027-01" })).toBe("2027-03");
  });
});
