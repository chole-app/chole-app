// Rules for importing the club's earlier match history (PLAN.md §6): roster selection, name cleanup,
// score conversion. Pure functions over the local data/legacy/*.json so the import script and tests share them.

export interface LegacyPlayer {
  legacyId: string;
  firstName: string;
  lastName: string;
  club: string | null;
  avatar: string | null;
}

export interface LegacyMatch {
  result_id: string;
  date: string;
  created_at: string | null;
  event_name: string;
  winner_id: string;
  winner_name: string;
  loser_id: string;
  loser_name: string;
  /** Game points from the winner's perspective. */
  games: { winner: number; loser: number }[];
}

const CHOLE_CLUBS = new Set(["chole", "cole"]);
export const isCholeClub = (club: string | null) => CHOLE_CLUBS.has((club ?? "").trim().toLowerCase());

/** Chole club players plus anyone (from the player list) who has played a Chole player. */
export function selectRoster(players: readonly LegacyPlayer[], matches: readonly LegacyMatch[]): Set<string> {
  const known = new Set(players.map((p) => p.legacyId));
  const chole = new Set(players.filter((p) => isCholeClub(p.club)).map((p) => p.legacyId));
  const roster = new Set(chole);
  for (const m of matches) {
    if (chole.has(m.winner_id) && known.has(m.loser_id)) roster.add(m.loser_id);
    if (chole.has(m.loser_id) && known.has(m.winner_id)) roster.add(m.winner_id);
  }
  return roster;
}

/** "MAURIZIO UZZIELLI" -> "Maurizio Uzzielli", "shai lilintal" -> "Shai Lilintal"; mixed case is kept. */
export function cleanName(first: string, last: string): string {
  return `${first} ${last}`
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(" ");
}

/** Games won by the match winner / loser. */
export function gamesWon(m: LegacyMatch): { winner: number; loser: number } {
  const winner = m.games.filter((g) => g.winner > g.loser).length;
  return { winner, loser: m.games.length - winner };
}

/** Winner has 2 -> Bo3, 3 -> Bo5, 4 -> Bo7. */
export function inferBestOf(winnerGames: number): 3 | 5 | 7 {
  const bo = winnerGames * 2 - 1;
  if (bo !== 3 && bo !== 5 && bo !== 7) throw new Error(`cannot infer best_of from ${winnerGames} games`);
  return bo;
}

/** Game points from the perspective of a = winner, b = loser (or flipped). */
export function gameScores(m: LegacyMatch, aIsWinner: boolean): { a: number; b: number }[] {
  return m.games.map((g) => (aIsWinner ? { a: g.winner, b: g.loser } : { a: g.loser, b: g.winner }));
}

