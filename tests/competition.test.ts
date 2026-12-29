import { describe, expect, it } from "vitest";
import {
  chanceOf,
  type CompetitionRules,
  DEFAULT_COMPETITION_RULES,
  defaultPrize,
  drawPlaces,
  gapToBetterDraw,
  pickWinners,
  type Score,
  scoreMonth,
  standings,
} from "@/lib/competition";
import { type RatedMatch, replay } from "@/lib/rating/replay";
import { mk } from "./helpers";

const IDS = ["me", "a", "b", "c", "d", "strong", "x", "y"];
/** Most tests leave the first-ever and weekly-opponent points out, to look at one rule at a time. */
const rules = { ...DEFAULT_COMPETITION_RULES, week_opponent_points: 0, first_ever_points: 0 };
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

describe("standings and draws", () => {
  const sc = (playerId: string, points: number, opponents = 1): Score => ({ playerId, points, opponents, wins: 0, weeks: [] });
  const all = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`p${i + 1}`, sc(`p${i + 1}`, 100 - i)]));
  const names = (s: Record<string, Score>) => new Map(Object.keys(s).map((k) => [k, k]));

  it("puts places 1-3 and 4-7 in the first draws and everyone else in the third", () => {
    const s = all(14);
    const t = standings(s, rules, names(s), new Set());
    expect(t.map((x) => x.draw)).toEqual([1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3]);
    expect(t.map((x) => x.place)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
    expect(drawPlaces(rules, 3)).toEqual([8, null]);
    expect(gapToBetterDraw(t, t[13])).toEqual({ place: 7, points: 7 });
  });

  it("moves a resting membership winner to the second draw", () => {
    const s = all(8);
    const t = standings(s, rules, names(s), new Set(["p1"]));
    expect(t.slice(0, 4).map((x) => x.playerId)).toEqual(["p2", "p3", "p4", "p1"]);
    expect(t[3]).toMatchObject({ place: 4, draw: 2, resting: true });
    expect(gapToBetterDraw(t, t[3])).toBeNull();
    // Never in draw 1, even with too few players to fill it.
    const two = all(2);
    expect(standings(two, rules, names(two), new Set(["p1"])).map((x) => [x.playerId, x.place, x.draw])).toEqual([
      ["p2", 1, 1],
      ["p1", 4, 2],
    ]);
  });

  it("breaks ties by different opponents, and leaves out staff", () => {
    const s = { a: sc("a", 10, 2), b: sc("b", 10, 4), staff: sc("staff", 50) };
    const t = standings(s, rules, new Map([["a", "a"], ["b", "b"]]), new Set());
    expect(t.map((x) => x.playerId)).toEqual(["b", "a"]);
  });

  it("shows the chance and the gap to the better draw", () => {
    const s = all(5);
    const t = standings(s, rules, names(s), new Set());
    expect(chanceOf(t, t[3])).toBeCloseTo(97 / (97 + 96));
    expect(gapToBetterDraw(t, t[4])).toEqual({ place: 3, points: 2 });
    expect(gapToBetterDraw(t, t[0])).toBeNull();
  });

  it("gives every point one ticket", () => {
    const s = { a: sc("a", 3), b: sc("b", 1) };
    const t = standings(s, rules, names(s), new Set());
    const wins = [0, 1, 2, 3].map((k) => pickWinners(t, (n) => (expect(n).toBe(4), k))[0].playerId);
    expect(wins).toEqual(["a", "a", "a", "b"]);
    // Nobody in draws 2 and 3: no winner there.
    expect(pickWinners(t, () => 0)).toHaveLength(1);
    expect(pickWinners([], () => 0)).toEqual([]);
  });

  it("starts each draw with its prize; a second T-shirt becomes drinks", () => {
    expect([defaultPrize(1, true), defaultPrize(2, false), defaultPrize(2, true), defaultPrize(3, true)]).toEqual([
      "membership", "shirt", "replacement", "drinks",
    ]);
  });
});
