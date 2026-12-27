import { describe, expect, it } from "vitest";
import { ACTIVE_MS, CHECK_IN_MS, type CheckIn, presentPlayers, type RecentMatch } from "@/lib/active-now";

const now = Date.parse("2026-12-20T18:00:00Z"); // 20:00 at the club
const MIN = 60_000;
const iso = (minAgo: number) => new Date(now - minAgo * MIN).toISOString();
const match = (minAgo: number, o: Partial<RecentMatch> = {}): RecentMatch => ({ a: "A", b: "B", submittedBy: "A", playedOn: "2026-12-20", createdAt: iso(minAgo), ...o });
const inAt = (playerId: string, minAgo: number): CheckIn => ({ playerId, checkedInAt: iso(minAgo), until: new Date(now - minAgo * MIN + CHECK_IN_MS).toISOString(), leftAt: null });
const leftAt = (playerId: string, minAgo: number): CheckIn => ({ playerId, checkedInAt: iso(minAgo + 5), until: iso(minAgo), leftAt: iso(minAgo) });
/** Minutes each player stays listed. */
const mins = (m: RecentMatch[], c: CheckIn[] = [], at = now) =>
  Object.fromEntries(Object.entries(presentPlayers(m, c, at)).map(([id, p]) => [id, (p.until - at) / MIN]));

describe("presentPlayers: matches", () => {
  it("covers both players until an hour after the match was logged", () => {
    expect(mins([match(15)])).toEqual({ A: 45, B: 45 });
    expect(mins([match(60)])).toEqual({});
  });
  it("uses each player's latest match", () => {
    expect(mins([match(5, { b: "C" }), match(50)])).toEqual({ A: 55, C: 55, B: 10 });
  });
  it("ignores a match logged for an earlier day", () => {
    expect(mins([match(5, { playedOn: "2026-12-19" })])).toEqual({});
  });
  it("still counts just after midnight for a match logged before it", () => {
    const midnight = Date.parse("2026-12-20T22:10:00Z"); // 00:10 on the 21st at the club
    expect(mins([match(0, { createdAt: "2026-12-20T21:50:00Z" })], [], midnight)).toEqual({ A: 40, B: 40 });
  });
  it("never exceeds an hour if clocks disagree", () => {
    expect(mins([match(-5)]).A).toBe(ACTIVE_MS / MIN);
  });
});

describe("presentPlayers: I'm here / I left", () => {
  it("lasts two hours", () => {
    expect(mins([], [inAt("A", 30), inAt("B", 120)])).toEqual({ A: 90 });
  });
  it("keeps the later end when a player also has a match", () => {
    expect(mins([match(10)], [inAt("A", 30), inAt("B", 115)])).toEqual({ A: 90, B: 50 });
  });
  it("leaving hides an earlier match of that player only", () => {
    expect(mins([match(10)], [leftAt("A", 2)])).toEqual({ B: 50 });
  });
  it("an opponent logging the match after they left doesn't bring them back", () => {
    expect(mins([match(2, { submittedBy: "B" })], [leftAt("A", 10)])).toEqual({ B: 58 });
  });
  it("logging a match themselves does", () => {
    expect(mins([match(2, { submittedBy: "A" })], [leftAt("A", 10)])).toEqual({ A: 58, B: 58 });
  });
  it("so does a match logged more than an hour after they left", () => {
    expect(mins([match(2, { submittedBy: "B" })], [leftAt("A", 70)])).toEqual({ A: 58, B: 58 });
  });
});
