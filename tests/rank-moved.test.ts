import { describe, expect, it } from "vitest";
import { nextRankView, rankChange } from "@/lib/rank-moved";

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

describe("nextRankView", () => {
  const s10 = { rated: 10, rating: 1500, rank: 4, order: ["a", "b", "c", "me", "d"] };
  const s11 = { rated: 11, rating: 1515, rank: 3, order: ["a", "b", "me", "c", "d"] };
  const s12 = { rated: 12, rating: 1532, rank: 2, order: ["a", "me", "b", "c", "d"] };

  it("shows nothing on a first visit", () => {
    const r = nextRankView("me", null, null, s10);
    expect(r.change).toBeNull();
    expect(r.session).toEqual({ me: "me", base: s10, lastSeenRated: 10 });
  });

  it("keeps the card stable across Strict Mode double-runs", () => {
    const run1 = nextRankView("me", null, s10, s11);
    const run2 = nextRankView("me", run1.session, s11, s11);
    expect(run1.change).toMatchObject({ matches: 1, delta: 15, rank: 3, passed: ["c"] });
    expect(run2.change).toEqual(run1.change);
  });

  it("accumulates sequential inline confirmations on the same page", () => {
    const initial = nextRankView("me", null, s10, s10);
    const after1 = nextRankView("me", initial.session, s10, s11);
    const after2 = nextRankView("me", after1.session, s11, s12);
    expect(after1.change).toMatchObject({ matches: 1, delta: 15, passed: ["c"] });
    expect(after2.change).toMatchObject({ matches: 2, delta: 32, rank: 2, passed: ["b", "c"] });
  });

  it("resets the baseline after dismissal so subsequent confirmations count from there", () => {
    const dismissed = { me: "me", base: s11, lastSeenRated: 11 };
    const after2 = nextRankView("me", dismissed, s11, s12);
    expect(after2.change).toMatchObject({ matches: 1, delta: 17, rank: 2, passed: ["b"] });
  });

  it("clears a stale card when returning via <Activity> after another page updated localStorage", () => {
    const shown = nextRankView("me", null, s10, s11);
    // Another page wrote s12 to localStorage while this page was hidden.
    const revealed = nextRankView("me", shown.session, s12, s12);
    expect(revealed.change).toBeNull();
    expect(revealed.session).toEqual({ me: "me", base: s12, lastSeenRated: 12 });
    // Even if server props haven't caught up yet, the stale card clears.
    const revealedStale = nextRankView("me", shown.session, s12, s11);
    expect(revealedStale.change).toBeNull();
  });

  it("resets when switching users or when a match is voided", () => {
    const prev = nextRankView("me", null, s10, s11);
    const switched = nextRankView("other", prev.session, s10, s10);
    expect(switched.change).toBeNull();
    expect(switched.session.me).toBe("other");

    const voided = nextRankView("me", prev.session, s11, { ...s10, rated: 9 });
    expect(voided.change).toBeNull();
    expect(voided.session).toEqual({ me: "me", base: { ...s10, rated: 9 }, lastSeenRated: 9 });
  });
});
