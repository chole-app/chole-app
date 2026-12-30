import { describe, expect, it } from "vitest";
import { type CompetitionRules, DEFAULT_COMPETITION_RULES, scoreMonth } from "@/lib/competition";
import { profilePoints, recentPace, recentPlay, waitFor } from "@/lib/prize-forecast";
import { type RatedMatch, replay } from "@/lib/rating/replay";
import { mk } from "./helpers";

const rules: CompetitionRules = {
  ...DEFAULT_COMPETITION_RULES,
  match_points: 1, win_points: 1, first_opponent_points: 1, week_points: 4, week_opponent_points: 1,
  upset_points: 1, upset_win_points: 1, weekly_limit: 3, opponent_limit: 1,
};

describe("prize forecast", () => {
  it("estimates a typical player's points from the rules, and follows a change", () => {
    // 4 weeks × (4 for the week + 3 matches + 1.5 wins + 4 opponents) + 4 new + 2 × (1 + ~0.83) for higher ratings.
    expect(profilePoints(rules, 4)).toBeGreaterThan(56);
    expect(profilePoints(rules, 4)).toBeLessThan(59);
    expect(profilePoints(rules, 4)).toBe(profilePoints(rules, 4));
    expect(profilePoints({ ...rules, week_points: 5 }, 4) - profilePoints(rules, 4)).toBeCloseTo(4);
    // The rating gap only says who counts as higher: half the opponents, whatever it is.
    expect(profilePoints({ ...rules, upset_gap: 1000 }, 4)).toBe(profilePoints(rules, 4));
    expect(profilePoints({ ...rules, first_ever_points: 20 }, 4)).toBe(profilePoints(rules, 4));
  });

  it("scores the last months like the app does, from the trimmed data", () => {
    const ids = ["me", "a", "b", "strong", "x"];
    const ms: RatedMatch[] = [
      ...[1, 2, 3, 4].flatMap((d) => [mk(`s${d}`, "strong", "x", `2026-05-0${d}`), mk(`m${d}`, "x", "me", `2026-05-0${d}`)]),
      mk("1", "me", "strong", "2026-07-02"),
      mk("2", "me", "a", "2026-09-03"),
      mk("3", "me", "strong", "2026-12-04"),
      mk("4", "b", "a", "2026-12-15"),
      mk("future", "me", "b", "2026-12-20"),
    ];
    const res = replay(ids, ms);
    const recent = recentPlay("2026-12-15", ms, res);
    expect(recent.months).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(recent.matches.map((m) => m.id)).toEqual(["1", "2", "3", "4"]);
    const steady = { ...rules, first_ever_points: 0 };
    const played = ms.filter((m) => m.id !== "future");
    const total = recent.months.reduce((sum, m) => sum + (scoreMonth(m, played, res, steady).me?.points ?? 0), 0);
    const pace = Object.fromEntries(recentPace(recent, rules).map((x) => [x.playerId, x.perMonth]));
    expect(pace.me).toBeCloseTo(total / (5 + 15 / 31));
    // b's first match was this month: counted as at least one whole month.
    expect(pace.b).toBe(scoreMonth("2026-12", played, res, steady).b.points);
  });

  it("gives whole weeks up to a month, then half months", () => {
    expect(waitFor(40, 58)).toEqual({ unit: "weeks", n: 3 });
    expect(waitFor(1, 1000)).toEqual({ unit: "weeks", n: 1 });
    expect(waitFor(58, 58)).toEqual({ unit: "months", n: 1 });
    expect(waitFor(200, 57.6)).toEqual({ unit: "months", n: 3.5 });
    expect(waitFor(720, 57.6)).toEqual({ unit: "months", n: 13 });
    expect(waitFor(200, 0)).toBeNull();
  });
});
