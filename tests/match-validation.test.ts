import { describe, expect, it } from "vitest";
import {
  isValidGame,
  parseGameInputs,
  scoreOptions,
  validateGames,
  validateMatch,
  validatePlayedOn,
  validateSetScore,
} from "@/lib/validation/match";

describe("validateSetScore", () => {
  it.each([
    [3, 2, 0], [3, 1, 2], [5, 3, 0], [5, 2, 3], [7, 4, 3], [7, 0, 4],
  ])("Bo%i %i-%i is valid", (bo, a, b) => expect(validateSetScore(bo, a, b)).toBeNull());

  it.each([
    [5, 3, 3], [5, 2, 2], [5, 4, 1], [3, 3, 0], [7, 3, 1], [5, -1, 3], [5, 3.5, 1],
  ])("Bo%i %i-%i is invalid", (bo, a, b) => expect(validateSetScore(bo, a, b)).toBe("invalid_set_score"));

  it("rejects other formats", () => expect(validateSetScore(4, 3, 1)).toBe("invalid_best_of"));
});

describe("isValidGame (to 11, win by 2 from 10-10)", () => {
  it.each([[11, 0], [11, 9], [12, 10], [14, 12], [9, 11], [10, 12]])("%i-%i is valid", (a, b) =>
    expect(isValidGame({ a, b })).toBe(true),
  );
  it.each([[11, 10], [10, 8], [12, 9], [13, 10], [11, 11], [15, 12]])("%i-%i is invalid", (a, b) =>
    expect(isValidGame({ a, b })).toBe(false),
  );
});

describe("validateGames", () => {
  it("accepts game points that add up to the set score", () => {
    expect(validateGames(3, 1, [{ a: 11, b: 8 }, { a: 9, b: 11 }, { a: 12, b: 10 }, { a: 11, b: 5 }])).toBeNull();
  });
  it("is optional", () => expect(validateGames(3, 1, null)).toBeNull());
  it("rejects a mismatch with the set score", () => {
    expect(validateGames(3, 1, [{ a: 11, b: 8 }, { a: 11, b: 8 }, { a: 11, b: 8 }])).toBe("games_do_not_match_sets");
  });
  it("rejects games played after the match was already won", () => {
    expect(validateGames(3, 1, [{ a: 11, b: 8 }, { a: 11, b: 8 }, { a: 11, b: 8 }, { a: 8, b: 11 }])).toBe(
      "games_do_not_match_sets",
    );
  });
  it("rejects impossible games", () => {
    expect(validateGames(3, 0, [{ a: 11, b: 10 }, { a: 11, b: 8 }, { a: 11, b: 8 }])).toBe("invalid_game_score");
  });
  it("rejects half-filled form rows instead of fabricating 11-0 bagels", () => {
    expect(parseGameInputs([{ me: "", opp: "" }, { me: "", opp: "" }])).toBeNull();
    expect(parseGameInputs([{ me: "11", opp: "0" }])).toEqual([{ a: 11, b: 0 }]);
    expect(validateGames(3, 0, parseGameInputs([{ me: "11", opp: "0" }, { me: "11", opp: "8" }, { me: "11", opp: "7" }]))).toBeNull();
    expect(validateGames(3, 0, parseGameInputs([{ me: "11", opp: "" }, { me: "11", opp: "8" }, { me: "11", opp: "7" }]))).toBe("invalid_game_score");
    expect(validateGames(3, 0, parseGameInputs([{ me: "", opp: "7" }, { me: "11", opp: "8" }, { me: "11", opp: "7" }]))).toBe("invalid_game_score");
  });
});

describe("validatePlayedOn", () => {
  const today = "2026-12-16";
  it("rejects future dates for everyone, admins included", () => {
    expect(validatePlayedOn("2026-12-17", today, false)).toBe("future_date");
    expect(validatePlayedOn("2026-12-17", today, true)).toBe("future_date");
  });
  it("lets players backdate 7 days, admins further", () => {
    expect(validatePlayedOn("2026-12-09", today, false)).toBeNull();
    expect(validatePlayedOn("2026-12-08", today, false)).toBe("too_old");
    expect(validatePlayedOn("2026-06-01", today, true)).toBeNull();
  });
  it("rejects garbage and impossible calendar dates", () => {
    expect(validatePlayedOn("16/12/2026", today, true)).toBe("invalid_date");
    expect(validatePlayedOn("2026-02-31", today, true)).toBe("invalid_date");
    expect(validatePlayedOn("2026-99-99", today, true)).toBe("invalid_date");
  });
});

describe("validateMatch", () => {
  const base = { playerA: "a", playerB: "b", bestOf: 5, setsA: 3, setsB: 1, playedOn: "2026-12-16" };
  it("accepts a normal match", () => expect(validateMatch(base, "2026-12-16", false)).toBeNull());
  it("rejects self-matches", () => expect(validateMatch({ ...base, playerB: "a" }, "2026-12-16", true)).toBe("self_match"));
});

describe("scoreOptions (I won / Opponent won)", () => {
  it("lists the submitter's wins and losses for the format", () => {
    expect(scoreOptions(5)).toEqual({
      iWon: [[3, 0], [3, 1], [3, 2]],
      theyWon: [[0, 3], [1, 3], [2, 3]],
    });
    expect(scoreOptions(3).iWon).toEqual([[2, 0], [2, 1]]);
  });
});
