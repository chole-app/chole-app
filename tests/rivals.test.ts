import { describe, expect, it } from "vitest";
import { replay } from "@/lib/rating/replay";
import { rivals } from "@/lib/rating/rivals";
import { mk } from "./helpers";

const ids = ["me", "b", "c", "d"];

describe("rivals", () => {
  it("is empty without enough matches", () => {
    const r = replay(ids, [mk("1", "me", "b", "2026-12-01"), mk("2", "c", "me", "2026-12-02")]);
    expect(rivals(r.players.me)).toEqual({ nemesis: null, favorite: null, mostPlayed: null });
    expect(rivals(undefined)).toEqual({ nemesis: null, favorite: null, mostPlayed: null });
  });

  it("finds the nemesis, the favorite opponent and the most played", () => {
    const r = replay(ids, [
      mk("1", "b", "me", "2026-12-01"),
      mk("2", "b", "me", "2026-12-02"),
      mk("3", "me", "b", "2026-12-03"), // vs b: 1-2
      mk("4", "me", "c", "2026-12-04"),
      mk("5", "me", "c", "2026-12-05"), // vs c: 2-0
      mk("6", "me", "d", "2026-12-06"),
      mk("7", "d", "me", "2026-12-07"),
      mk("8", "me", "d", "2026-12-08"),
      mk("9", "d", "me", "2026-12-09"), // vs d: 2-2, 4 matches
    ]);
    expect(rivals(r.players.me)).toEqual({
      nemesis: { opponentId: "b", wins: 1, losses: 2 },
      favorite: { opponentId: "c", wins: 2, losses: 0 },
      mostPlayed: { opponentId: "d", wins: 2, losses: 2 },
    });
  });

  it("doesn't repeat the nemesis as most played; ties go to the most recent", () => {
    const r = replay(ids, [
      mk("1", "b", "me", "2026-12-01"),
      mk("2", "b", "me", "2026-12-02"),
      mk("3", "c", "me", "2026-12-03"),
      mk("4", "c", "me", "2026-12-04"),
      mk("5", "b", "me", "2026-12-05"),
      mk("6", "c", "me", "2026-12-06"),
    ]);
    const x = rivals(r.players.me);
    expect(x.nemesis).toEqual({ opponentId: "c", wins: 0, losses: 3 });
    // The most played (c, by recency) is already the nemesis: no separate card.
    expect(x.mostPlayed).toBeNull();
  });
});
