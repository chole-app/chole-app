import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { RatedMatch } from "@/lib/rating/replay";
import { gamesWon, selectRoster, type LegacyMatch, type LegacyPlayer } from "@/lib/legacy-roster";

const DATA = join(__dirname, "..", "data", "legacy");

/** The imported history is kept locally only (gitignored), so tests that need it skip without it. */
export const hasLegacyData = existsSync(join(DATA, "players.json"));

export function loadLegacy() {
  if (!hasLegacyData) return { players: [] as LegacyPlayer[], matches: [] as LegacyMatch[], roster: new Set<string>(), rated: [] as RatedMatch[] };
  const players = JSON.parse(readFileSync(join(DATA, "players.json"), "utf8")) as LegacyPlayer[];
  const matches = JSON.parse(readFileSync(join(DATA, "matches.json"), "utf8")) as LegacyMatch[];
  const roster = selectRoster(players, matches);
  const rated: RatedMatch[] = matches
    .filter((m) => roster.has(m.winner_id) && roster.has(m.loser_id))
    .map((m) => {
      const g = gamesWon(m);
      return {
        id: m.result_id,
        playerA: m.winner_id,
        playerB: m.loser_id,
        setsA: g.winner,
        setsB: g.loser,
        playedOn: m.date,
        createdAt: m.created_at ?? "",
      };
    });
  return { players, matches, roster, rated };
}

/** Rows of data/legacy/simulated_ratings.csv, written by data/legacy/simulate_ratings.py. */
export function loadSimulated() {
  if (!hasLegacyData) return [];
  const [header, ...lines] = readFileSync(join(DATA, "simulated_ratings.csv"), "utf8").trim().split("\n");
  const cols = header.split(",");
  return lines.map((line) => {
    // Names may contain commas only if quoted; our names don't, so a plain split is fine.
    const v = line.split(",");
    const row = Object.fromEntries(cols.map((c, i) => [c, v[i]]));
    return {
      id: row.legacy_id,
      rating: Number(row.new_rating),
      rd: Number(row.rd),
      rated: Number(row.rated_matches),
      record: row.record,
      status: row.status,
    };
  });
}

/** Tiny builder for synthetic matches. */
export function mk(
  id: string,
  a: string,
  b: string,
  playedOn: string,
  aWins = true,
  createdAt = `${playedOn}T12:00:00.000Z`,
): RatedMatch {
  return { id, playerA: a, playerB: b, setsA: aWins ? 3 : 1, setsB: aWins ? 1 : 3, playedOn, createdAt };
}
