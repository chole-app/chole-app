import { describe, expect, it } from "vitest";
import { cleanName, gameScores, gamesWon, inferBestOf, isCholeClub } from "@/lib/legacy-roster";
import { validateGames, validateSetScore } from "@/lib/validation/match";
import { hasLegacyData, loadLegacy } from "./helpers";

describe.skipIf(!hasLegacyData)("imported roster", () => {
  const { players, matches, roster, rated } = loadLegacy();

  it("is the 30 Chole players plus the 5 who played them", () => {
    expect(players.filter((p) => isCholeClub(p.club)).length).toBe(30);
    expect(roster.size).toBe(35);
    for (const id of ["M14323", "M20049", "M22450", "M22541", "M17270"]) expect(roster.has(id)).toBe(true);
    expect(roster.has("M20069")).toBe(false); // alon froik never played a Chole player
  });

  it("keeps 159 rated matches and 71 external ones", () => {
    expect(rated.length).toBe(159);
    const external = matches.filter((m) => !(roster.has(m.winner_id) && roster.has(m.loser_id)));
    expect(external.length).toBe(71);
  });

  it("converts every imported match into a valid score with inferred best_of", () => {
    for (const m of matches) {
      const g = gamesWon(m);
      const bo = inferBestOf(g.winner);
      expect(validateSetScore(bo, g.winner, g.loser)).toBeNull();
      expect(validateGames(g.winner, g.loser, gameScores(m, true))).toBeNull();
      expect(validateGames(g.loser, g.winner, gameScores(m, false))).toBeNull();
    }
  });
});

describe("cleanName", () => {
  it.each([
    ["MAURIZIO", "UZZIELLI", "Maurizio Uzzielli"],
    ["shai", "lilintal", "Shai Lilintal"],
    ["GILI", "MERKUR", "Gili Merkur"],
    ["Yuval", "Chacho's", "Yuval Chacho's"],
    ["Nehal ", " Ambulkar ", "Nehal Ambulkar"],
    ["McDonald", "x", "McDonald X"],
  ])("%s %s -> %s", (f, l, out) => expect(cleanName(f, l)).toBe(out));
});

it("infers best_of from the winner's games", () => {
  expect([2, 3, 4].map(inferBestOf)).toEqual([3, 5, 7]);
  expect(() => inferBestOf(5)).toThrow();
});
