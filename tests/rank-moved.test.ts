import { describe, expect, it } from "vitest";
import { rankChange } from "@/lib/rank-moved";

describe("rankChange", () => {
  const prev = { rated: 10, rating: 1500.4, rank: 4, order: ["a", "b", "c", "me", "d"] };

  it("shows nothing on a first visit or without new matches", () => {
    expect(rankChange("me", null, prev)).toBeNull();
    expect(rankChange("me", prev, { ...prev })).toBeNull();
    expect(rankChange("me", prev, { ...prev, rated: 9 })).toBeNull(); // a match was voided
  });

  it("lists who you passed, best first", () => {
    const now = { rated: 12, rating: 1531.6, rank: 2, order: ["a", "me", "c", "b", "d"] };
    expect(rankChange("me", prev, now)).toEqual({
      matches: 2,
      delta: 32,
      rank: 2,
      newlyRanked: false,
      passed: ["b", "c"],
      toRanked: 0,
    });
  });

  it("drops without passing anyone", () => {
    const now = { rated: 11, rating: 1490, rank: 5, order: ["a", "b", "c", "d", "me"] };
    expect(rankChange("me", prev, now)).toMatchObject({ delta: -10, rank: 5, passed: [] });
  });

  it("uses the default cutoff (3) when the snapshot doesn't say", () => {
    const p1 = { rated: 0, rating: 1500, rank: null, order: [] };
    expect(rankChange("me", p1, { ...p1, rated: 1 })).toMatchObject({ toRanked: 2 });
  });

  it("provisional: counts matches left, then celebrates the first rank", () => {
    const p1 = { rated: 2, rating: 1600, rank: null, order: ["a", "b"], provisionalMatches: 5 };
    expect(rankChange("me", p1, { ...p1, rated: 3, rating: 1650 })).toMatchObject({ toRanked: 2, newlyRanked: false, passed: [] });
    expect(rankChange("me", { ...p1, rated: 4 }, { rated: 5, rating: 1700, rank: 1, order: ["me", "a", "b"] })).toMatchObject({
      newlyRanked: true,
      rank: 1,
      toRanked: 0,
      passed: [],
    });
  });
});
