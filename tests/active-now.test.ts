import { describe, expect, it } from "vitest";
import { ACTIVE_MS, activePlayers } from "@/lib/active-now";

const now = Date.parse("2026-12-20T18:00:00Z"); // 20:00 at the club
const at = (minAgo: number, playedOn = "2026-12-20", a = "A", b = "B") => ({ a, b, playedOn, createdAt: new Date(now - minAgo * 60_000).toISOString() });

describe("activePlayers", () => {
  it("covers both players until an hour after the match was logged", () => {
    expect(activePlayers([at(15)], now)).toEqual({ A: 45 * 60_000, B: 45 * 60_000 });
    expect(activePlayers([at(60)], now)).toEqual({});
  });
  it("uses each player's latest match", () => {
    expect(activePlayers([at(5, undefined, "A", "C"), at(50)], now)).toEqual({ A: 55 * 60_000, C: 55 * 60_000, B: 10 * 60_000 });
  });
  it("ignores a match logged for an earlier day", () => {
    expect(activePlayers([at(5, "2026-12-19")], now)).toEqual({});
  });
  it("still counts just after midnight for a match logged before it", () => {
    const midnight = Date.parse("2026-12-20T22:10:00Z"); // 00:10 on the 21st at the club
    expect(activePlayers([{ a: "A", b: "B", playedOn: "2026-12-20", createdAt: "2026-12-20T21:50:00Z" }], midnight)).toEqual({ A: 40 * 60_000, B: 40 * 60_000 });
  });
  it("never exceeds an hour if clocks disagree", () => {
    expect(activePlayers([at(-5)], now).A).toBe(ACTIVE_MS);
  });
});
