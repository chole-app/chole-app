import { describe, expect, it } from "vitest";
import {
  activeMonth,
  type CompetitionRules,
  DEFAULT_COMPETITION_RULES,
  evaluatePrize,
  isIlsPerPoint,
  nextMatchPoints,
  pointsFor,
  type Score,
  scoreMonth,
  scoreMonths,
  scoreYear,
  spendablePoints,
  yearlyStandings,
} from "@/lib/competition";
import { type RatedMatch, replay } from "@/lib/rating/replay";
import { mk } from "./helpers";

const IDS = ["me", "a", "b", "c", "d", "strong", "x", "y"];
/** Most tests leave the first-ever, weekly-opponent and higher-rating win points out, to look at one rule at a time. */
const rules = { ...DEFAULT_COMPETITION_RULES, week_opponent_points: 0, first_ever_points: 0, upset_win_points: 0 };
const score = (ms: RatedMatch[], r: CompetitionRules = rules, month = "2027-02") => scoreMonth(month, ms, replay(IDS, ms), r);
const kinds = (s: Score, week: number, i: number) => s.weeks.find((w) => w.week === week)!.matches[i].parts.map((p) => p.kind);

/** January: `strong` and `me` both get ranked, with `strong` far above. */
const january = [1, 2, 3, 4].flatMap((d) => [mk(`s${d}`, "strong", "x", `2027-01-0${d}`), mk(`m${d}`, "y", "me", `2027-01-0${d}`)]);

describe("scoreMonth", () => {
  it("gives match, win, first-opponent and week points", () => {
    const s = score([mk("1", "me", "a", "2027-02-01"), mk("2", "me", "a", "2027-02-03", false)]);
    // Win: 2+1+2. Loss: 2. The week: 2, once.
    expect(s.me.points).toBe(9);
    expect(s.a.points).toBe(2 + 2 + (2 + 1) + 2);
    expect(kinds(s.me, 0, 0)).toEqual(["match", "win", "first"]);
    expect(kinds(s.me, 0, 1)).toEqual(["match"]);
  });

  it("counts only the first 3 matches of a week, in playing order", () => {
    const ms = ["a", "b", "c", "d"].map((o, i) => mk(`${i}`, "me", o, `2027-02-0${i + 1}`));
    const s = score([...ms].reverse());
    expect(s.me.points).toBe(3 * 5 + 2);
    expect(s.me.weeks[0].matches[3]).toMatchObject({ opponentId: "d", points: 0, skipped: "week" });
    // The opponent's own limit is separate: d's match counts for d.
    expect(s.d.points).toBe(2 + 2 + 2);
  });

  it("weeks are days 1-7, 8-14, 15-21 and 22 to the end", () => {
    const s = score([7, 8, 14, 15, 21, 22, 28].map((d) => mk(`${d}`, "me", "a", `2027-02-${String(d).padStart(2, "0")}`)));
    expect(s.me.weeks.map((w) => w.week)).toEqual([0, 1, 2, 3]);
    expect(s.me.weeks.map((w) => w.matches.length)).toEqual([1, 2, 2, 2]);
    const jan = score([mk("1", "me", "a", "2027-01-22"), mk("2", "me", "a", "2027-01-31")], rules, "2027-01");
    expect(jan.me.weeks).toHaveLength(1);
  });

  it("a third match against the same opponent gives nothing and leaves the weekly limit alone", () => {
    const s = score([
      mk("1", "me", "a", "2027-02-01"),
      mk("2", "me", "a", "2027-02-02"),
      mk("3", "me", "a", "2027-02-03"),
      mk("4", "me", "b", "2027-02-04"),
    ]);
    expect(s.me.weeks[0].matches[2]).toMatchObject({ points: 0, skipped: "opponent" });
    expect(s.me.weeks[0].matches[3]).toMatchObject({ points: 5, skipped: null });
    expect(s.me.weeks[0].counted).toBe(3);
  });

  it("gives the higher-rating bonus once per opponent, also after the weekly limit", () => {
    const fill = ["a", "b", "c"].map((o, i) => mk(`f${i}`, "me", o, `2027-02-0${i + 1}`));
    const s = score([...january, ...fill, mk("u1", "me", "strong", "2027-02-05"), mk("u2", "me", "strong", "2027-02-08")]);
    expect(s.me.weeks[0].matches[3]).toMatchObject({ skipped: "week", points: 2, parts: [{ kind: "upset", points: 2 }] });
    // Its first counted match against `strong`, but the month's bonus is used.
    expect(kinds(s.me, 1, 0)).toEqual(["match", "win", "first"]);
    // Playing someone lower gives no bonus.
    expect(s.strong.weeks[0].matches[0].parts.map((p) => p.kind)).toEqual(["match", "first"]);
  });

  it("gives the higher-rating bonus for a loss too, and a later win doesn't add another", () => {
    const s = score([...january, mk("1", "me", "strong", "2027-02-01", false), mk("2", "me", "strong", "2027-02-08")]);
    expect(kinds(s.me, 0, 0)).toEqual(["match", "first", "upset"]);
    expect(kinds(s.me, 1, 0)).toEqual(["match", "win"]);
    // The higher-rated player gets no bonus, winning or losing.
    expect(s.strong.weeks.flatMap((w) => w.matches.flatMap((m) => m.parts.map((p) => p.kind)))).not.toContain("upset");
  });

  it("gives more for beating a higher-rated player: once per opponent, after an earlier loss too, and over the limits", () => {
    const r = { ...rules, upset_win_points: 3 };
    const at = (d: number, o: string, won = true) => mk(`${d}${o}`, "me", o, `2027-02-${String(d).padStart(2, "0")}`, won);
    // Lost, then won twice.
    const s = score([...january, at(1, "strong", false), at(8, "strong"), at(15, "strong")], r);
    expect(kinds(s.me, 0, 0)).toEqual(["match", "first", "upset"]);
    expect(kinds(s.me, 1, 0)).toEqual(["match", "win", "upsetWin"]);
    expect(kinds(s.me, 2, 0)).toEqual(["match", "win"]);
    // A first win gives both, even as the week's fourth match.
    const over = score([...january, at(1, "a"), at(2, "b"), at(3, "c"), at(4, "strong")], r);
    expect(over.me.weeks[0].matches[3]).toMatchObject({ skipped: "week", points: 5, parts: [{ kind: "upset", points: 2 }, { kind: "upsetWin", points: 3 }] });
    // Beating someone lower gives nothing more.
    expect(kinds(s.strong, 0, 0)).toEqual(["match", "win", "first"]);
  });

  it("uses start-of-month ratings, and skips provisional players for the higher-rating bonus", () => {
    // Both players are new this month: no rating to compare.
    const s = score([...january, mk("1", "a", "strong", "2027-02-01")]);
    expect(kinds(s.a, 0, 0)).toEqual(["match", "win", "first"]);
    // A gap above the real one switches it off.
    const far = score([...january, mk("1", "me", "strong", "2027-02-01")], { ...rules, upset_gap: 1000 });
    expect(kinds(far.me, 0, 0)).toEqual(["match", "win", "first"]);
  });

  it("gives a point for the week's first match against each opponent, also over the limits", () => {
    const at = (d: number, o: string) => mk(`${d}${o}`, "me", o, `2027-02-${String(d).padStart(2, "0")}`, false);
    const s = score(
      [at(1, "a"), at(2, "b"), at(3, "c"), at(4, "d"), at(5, "d"), at(8, "a"), at(15, "a"), at(16, "a")],
      { ...rules, week_opponent_points: 1 },
    );
    const got = s.me.weeks.map((w) => w.matches.map((m) => [m.points, m.skipped]));
    expect(got[0]).toEqual([[5, null], [5, null], [5, null], [1, "week"], [0, "week"]]);
    expect(got[1]).toEqual([[3, null]]);
    // The limit against one opponent is weekly: both of these count.
    expect(got[2]).toEqual([[3, null], [2, null]]);
    expect(s.me.points).toBe(16 + 3 + 5 + 3 * 2);
  });

  it("the limit against one opponent starts again every week", () => {
    const s = score([1, 2, 3, 8, 9, 10].map((d) => mk(`${d}`, "me", "a", `2027-02-${String(d).padStart(2, "0")}`, false)));
    expect(s.me.weeks.map((w) => w.matches.map((m) => m.skipped))).toEqual([[null, null, "opponent"], [null, null, "opponent"]]);
    // The month's first match against a is still once.
    expect(s.me.points).toBe(4 + 2 + 0 + 2 + 2 + 0 + 2 * 2);
  });

  it("gives both players points for their first match ever, once, also over the limits", () => {
    const r = { ...rules, first_ever_points: 2 };
    const at = (d: number, o: string) => mk(`${d}${o}`, "me", o, `2027-02-0${d}`, false);
    // They met a year ago: not new. b, c and d are; d comes after the 3 weekly matches.
    const s = score([mk("old", "a", "me", "2026-02-01"), at(1, "a"), at(2, "b"), at(3, "c"), at(4, "d"), at(5, "d")], r);
    expect(s.me.weeks[0].matches.map((m) => [m.points, m.skipped])).toEqual([[4, null], [6, null], [6, null], [2, "week"], [0, "week"]]);
    expect(kinds(s.d, 0, 0)).toContain("everFirst");
    expect(kinds(s.d, 0, 1)).not.toContain("everFirst");
  });

  it("follows changed settings", () => {
    const s = score([mk("1", "me", "a", "2027-02-01"), mk("2", "me", "b", "2027-02-02")], { ...rules, week_points: 0, win_points: 0, weekly_limit: 1 });
    expect(s.me.points).toBe(4);
    expect(kinds(s.me, 0, 0)).toEqual(["match", "first"]);
  });
});

describe("scoreYear and evaluatePrize", () => {
  it("sums points across months within the year starting from firstMonth", () => {
    const ms = [
      mk("dec", "me", "a", "2026-12-15"), // previous year: ignored
      mk("jan", "me", "a", "2027-01-10"), // before firstMonth 2027-02: ignored
      mk("feb", "me", "a", "2027-02-10"),
      mk("mar1", "me", "b", "2027-03-05"),
      mk("mar2", "me", "a", "2027-03-06", false),
    ];
    const ys = scoreYear(2027, "2027-03", "2027-02", ms, replay(IDS, ms), rules);
    expect(ys.me.points).toBe(7 + (7 + 4));
    expect(ys.me.opponents).toBe(2);
    expect(ys.me.wins).toBe(2);
    expect(Object.keys(ys.me.months)).toEqual(["2027-02", "2027-03"]);

    const board = yearlyStandings(ys, new Map([["me", "Me"], ["a", "A"], ["b", "B"]]));
    expect(board[0].playerId).toBe("me");
    expect(board[0].place).toBe(1);
  });

  it("points never expire: the total runs across years, while the leaderboard's year starts again", () => {
    const ms = [mk("nov", "me", "a", "2027-11-10"), mk("jan", "me", "b", "2028-01-10"), mk("early", "me", "c", "2027-01-10")];
    const res = replay(IDS, ms);
    const total = scoreMonths("2027-02", "2028-01", ms, res, rules).me;
    expect(total.points).toBe(14);
    expect(Object.keys(total.months)).toEqual(["2027-11", "2028-01"]);
    expect(scoreYear(2028, "2028-01", "2027-02", ms, res, rules).me.points).toBe(7);
    expect(scoreMonths("2028-02", "2028-01", ms, res, rules)).toEqual({});
  });

  it("a finished month keeps the scoring values it had", () => {
    const ms = [mk("feb", "me", "a", "2027-02-10"), mk("mar", "me", "b", "2027-03-05")];
    const changed = { ...rules, week_points: 10 };
    const year = (c: typeof changed & { month_rules?: Record<string, Partial<CompetitionRules>> }) =>
      scoreYear(2027, "2027-03", "2027-02", ms, replay(IDS, ms), c).me;
    expect(year(changed).months["2027-02"].points).toBe(15);
    const kept = year({ ...changed, month_rules: { "2027-02": rules } });
    expect(kept.months["2027-02"].points).toBe(7);
    expect(kept.months["2027-03"].points).toBe(15);
    expect(kept.points).toBe(22);
  });

  it("points from a match that can still be disputed can't be spent yet", () => {
    const old = mk("old", "me", "a", "2027-02-10");
    const recent = mk("recent", "me", "b", "2027-02-20");
    const ms = [old, recent];
    const year = (list: RatedMatch[]) => scoreYear(2027, "2027-02", "2027-02", list, replay(IDS, ms), rules);
    expect(year(ms).me.points).toBe(14);
    expect(spendablePoints("me", year(ms), year([old]))).toBe(7);
    expect(spendablePoints("me", year(ms), year(ms))).toBe(14);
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
    expect(evaluatePrize(basePrize, { ...baseCtx, isStaff: true }).reason).toBe("staff");
    expect(evaluatePrize(basePrize, { ...baseCtx, loggedIn: false }).reason).toBe("logged_out");
  });
});

describe("nextMatchPoints", () => {
  const all: CompetitionRules = {
    ...DEFAULT_COMPETITION_RULES,
    match_points: 1, win_points: 1, first_opponent_points: 1, first_ever_points: 3, week_opponent_points: 1, week_points: 4,
    upset_points: 1, upset_win_points: 1, weekly_limit: 2, opponent_limit: 1,
  };
  const next = (ms: RatedMatch[], day: string, opps = ["a", "b", "strong"]) => nextMatchPoints("me", opps, day, ms, replay(IDS, ms), all);

  it("says what each opponent is worth, and why", () => {
    const { weekBonus, opponents } = next([...january, mk("1", "me", "a", "2027-01-20"), mk("2", "x", "b", "2027-02-01")], "2027-02-02");
    expect(weekBonus).toBe(4);
    expect(opponents.map((o) => [o.opponentId, o.lastMet, o.loss, o.win])).toEqual([
      ["a", "beforeThisMonth", 3, 4],
      ["b", "never", 6, 7],
      ["strong", "never", 7, 9],
    ]);
  });

  it("follows the limits, and starts again with a new week and month", () => {
    const ms = [...january, mk("1", "me", "a", "2027-02-01")];
    expect(next(ms, "2027-02-02").weekBonus).toBe(0);
    expect(next(ms, "2027-02-02").opponents[0]).toMatchObject({ lastMet: "thisWeek", loss: 0, win: 0 });
    expect(next(ms, "2027-02-08").opponents[0]).toMatchObject({ lastMet: "thisMonth", loss: 2, win: 3 });
    // The weekly limit is used up: a new opponent still gives the points that are always given.
    const full = [...ms, mk("2", "me", "c", "2027-02-02")];
    expect(next(full, "2027-02-03").opponents[1]).toMatchObject({ lastMet: "never", loss: 4, win: 4 });
  });

  it("promises exactly what the match then gives", () => {
    const ms = [...january, mk("1", "me", "a", "2027-02-01"), mk("2", "strong", "me", "2027-02-01")];
    for (const day of ["2027-02-01", "2027-02-03", "2027-02-09"]) {
      const { weekBonus, opponents } = next(ms, day);
      const total = (list: RatedMatch[]) => scoreMonth("2027-02", list, replay(IDS, ms), all).me.points;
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
