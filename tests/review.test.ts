import { describe, expect, it } from "vitest";
import {
  dayOfMonth,
  isIsoMonth,
  monthEnd,
  monthStart,
  nextMonth,
  prevMonth,
  prevWeekStart,
  weekEnd,
  weekStart,
  weekdayOf,
} from "@/lib/dates";
import { monthHighlights } from "@/lib/rating/awards";
import { replay, type ReplayPlayer } from "@/lib/rating/replay";
import { buildReview } from "@/lib/rating/review";
import { mk } from "./helpers";

const P = (id: string, status: "active" | "deactivated" = "active"): ReplayPlayer => ({ id, name: id, status });

describe("review date helpers", () => {
  it("computes weekday, Sun–Sat week bounds, and previous week", () => {
    // 2026-12-20 is Sunday, 2026-12-21 is Monday, 2026-12-26 is Saturday
    expect(weekdayOf("2026-12-20")).toBe(0);
    expect(weekdayOf("2026-12-21")).toBe(1);
    expect(weekdayOf("2026-12-26")).toBe(6);

    expect(weekStart("2026-12-21")).toBe("2026-12-20");
    expect(weekEnd("2026-12-20")).toBe("2026-12-26");
    expect(prevWeekStart("2026-12-20")).toBe("2026-12-13");
    expect(prevWeekStart("2026-12-21")).toBe("2026-12-13");
  });

  it("computes month bounds, prev/next across year boundaries, and leap years", () => {
    expect(dayOfMonth("2026-12-01")).toBe(1);
    expect(monthStart("2026-12")).toBe("2026-12-01");
    expect(monthEnd("2026-12")).toBe("2026-12-31");
    expect(monthEnd("2024-02")).toBe("2024-02-29");
    expect(monthEnd("2026-02")).toBe("2026-02-28");

    expect(prevMonth("2026-01")).toBe("2025-12");
    expect(nextMonth("2025-12")).toBe("2026-01");

    expect(isIsoMonth("2026-12")).toBe(true);
    expect(isIsoMonth("2026-13")).toBe(false);
    expect(isIsoMonth("2026-12-01")).toBe(false);
  });
});

describe("buildReview", () => {
  const players = [P("a"), P("b"), P("c"), P("d")];
  // November establishes a, b, c
  const nov = [
    mk("n1", "a", "b", "2026-11-01"),
    mk("n2", "a", "c", "2026-11-02"),
    mk("n3", "b", "c", "2026-11-03"),
    mk("n4", "a", "b", "2026-11-04"),
    mk("n5", "b", "c", "2026-11-05"),
    mk("n6", "c", "a", "2026-11-06", false),
  ];
  // Week 2026-12-13..2026-12-19: c wins 3 in a row (including against top-rated a)
  const decWeek = [
    mk("w1", "c", "b", "2026-12-14"),
    mk("w2", "c", "a", "2026-12-15"),
    mk("w3", "c", "b", "2026-12-17"),
  ];
  // Later match after the reviewed week (should not leak into 2026-12-13..2026-12-19)
  const later = [mk("l1", "a", "c", "2026-12-21")];

  const allMatches = [...nov, ...decWeek, ...later];
  const fullResult = replay(
    players.map((p) => p.id),
    allMatches,
  );

  it("computes weekly review up to period end without leaking future matches", () => {
    const rev = buildReview(fullResult, players, allMatches, {
      kind: "week",
      start: "2026-12-13",
      end: "2026-12-19",
      today: "2026-12-21",
    });

    expect(rev.period.isInProgress).toBe(false);
    expect(rev.matchesCount).toBe(3);
    expect(rev.setsCount).toBe(12);
    expect(rev.activePlayersCount).toBe(3);
    expect(rev.highlights.mostImproved?.playerId).toBe("c");
    expect(rev.highlights.mostActive).toMatchObject({ playerId: "c", value: 3 });
    expect(rev.topMovers[0]?.playerId).toBe("c");
    // c won 3 in a row ending on 2026-12-17 (before l1 on 2026-12-21)
    expect(rev.hotStreaks[0]).toMatchObject({ playerId: "c", streak: 3 });
    // rankDelta should reflect c climbing from 3rd before the week
    const cRow = rev.topLadder.find((r) => r.playerId === "c");
    expect(cRow).toBeDefined();
    expect(cRow!.rankDelta).toBeGreaterThan(0);
  });

  it("gives a week's highlights to the next in line after club staff", () => {
    const week = { kind: "week", start: "2026-12-13", end: "2026-12-19", today: "2026-12-21" } as const;
    const rev = buildReview(fullResult, players.map((p) => (p.id === "c" ? { ...p, staff: true } : p)), allMatches, week);
    expect(rev.highlights.mostActive).not.toBeNull();
    expect(Object.values(rev.highlights).some((h) => h?.playerId === "c")).toBe(false);
  });

  it("matches monthHighlights for monthly reviews", () => {
    const rev = buildReview(fullResult, players, allMatches, {
      kind: "month",
      start: "2026-12-01",
      end: "2026-12-31",
      today: "2026-12-21",
    });
    const mh = monthHighlights(fullResult, players, "2026-12", { excludeDeactivated: true });
    expect(rev.period.isInProgress).toBe(true);
    expect(rev.highlights.mostImproved?.playerId ?? null).toBe(mh.mostImproved?.playerId ?? null);
    expect(rev.highlights.mostActive?.playerId ?? null).toBe(mh.mostActive?.playerId ?? null);
    expect(rev.highlights.giantKiller?.playerId ?? null).toBe(mh.giantKiller?.playerId ?? null);
  });

  it("handles an empty period cleanly", () => {
    const rev = buildReview(fullResult, players, allMatches, {
      kind: "week",
      start: "2026-10-04",
      end: "2026-10-10",
      today: "2026-12-21",
    });
    expect(rev.matchesCount).toBe(0);
    expect(rev.setsCount).toBe(0);
    expect(rev.activePlayersCount).toBe(0);
    expect(rev.highlights).toEqual({ mostImproved: null, mostActive: null, giantKiller: null });
    expect(rev.topMovers).toEqual([]);
    expect(rev.hotStreaks).toEqual([]);
  });
});
