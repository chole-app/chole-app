// Match validation shared by client and server (PLAN.md §9).
// "Sets" in the schema are the games won in the match (table tennis games to 11).

import { addDays, daysBetween, isIsoDate } from "../dates";

export const BEST_OF = [3, 5, 7] as const;
export type BestOf = (typeof BEST_OF)[number];
export const MAX_BACKDATE_DAYS = 7;

export interface GameScore {
  a: number;
  b: number;
}

export type ValidationError =
  | "invalid_best_of"
  | "invalid_set_score"
  | "self_match"
  | "invalid_game_score"
  | "games_do_not_match_sets"
  | "invalid_date"
  | "future_date"
  | "too_old";

export const gamesToWin = (bestOf: BestOf) => (bestOf + 1) / 2;

export function isBestOf(n: number): n is BestOf {
  return (BEST_OF as readonly number[]).includes(n);
}

/** Winner has exactly (bestOf+1)/2 games, loser fewer. */
export function validateSetScore(bestOf: number, setsA: number, setsB: number): ValidationError | null {
  if (!isBestOf(bestOf)) return "invalid_best_of";
  const need = gamesToWin(bestOf);
  const ok =
    Number.isInteger(setsA) &&
    Number.isInteger(setsB) &&
    setsA >= 0 &&
    setsB >= 0 &&
    Math.max(setsA, setsB) === need &&
    Math.min(setsA, setsB) < need;
  return ok ? null : "invalid_set_score";
}

/** One game to 11, win by 2 from 10-10. */
export function isValidGame({ a, b }: GameScore): boolean {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a === b) return false;
  const win = Math.max(a, b);
  const lose = Math.min(a, b);
  return lose <= 9 ? win === 11 : win === lose + 2;
}

/** Optional game points: each game valid, and game wins add up to the set score. */
export function validateGames(
  setsA: number,
  setsB: number,
  games: readonly GameScore[] | null | undefined,
): ValidationError | null {
  if (!games || games.length === 0) return null;
  if (!games.every(isValidGame)) return "invalid_game_score";
  const wonA = games.filter((g) => g.a > g.b).length;
  const wonB = games.length - wonA;
  if (wonA !== setsA || wonB !== setsB) return "games_do_not_match_sets";
  // The match ends as soon as someone reaches the target: the last game must be the winner's.
  const last = games[games.length - 1];
  const winnerIsA = setsA > setsB;
  if (winnerIsA !== last.a > last.b) return "games_do_not_match_sets";
  return null;
}

/** No future dates for anyone; non-admins can backdate at most 7 days. `today` is club-local. */
export function validatePlayedOn(playedOn: string, today: string, isAdmin: boolean): ValidationError | null {
  if (!isIsoDate(playedOn)) return "invalid_date";
  if (daysBetween(today, playedOn) > 0) return "future_date";
  if (!isAdmin && playedOn < addDays(today, -MAX_BACKDATE_DAYS)) return "too_old";
  return null;
}

export interface MatchInput {
  playerA: string;
  playerB: string;
  bestOf: number;
  setsA: number;
  setsB: number;
  games?: readonly GameScore[] | null;
  playedOn: string;
}

/** Converts form game inputs to GameScore[], returning null when all blank and -1 for missing cells in partial input so validateGames rejects them. */
export function parseGameInputs(games: readonly { me: string; opp: string }[]): GameScore[] | null {
  const filled = games.filter((g) => g.me !== "" || g.opp !== "");
  if (filled.length === 0) return null;
  return games.map((g) => ({
    a: g.me === "" ? -1 : Number(g.me),
    b: g.opp === "" ? -1 : Number(g.opp),
  }));
}

export function validateMatch(m: MatchInput, today: string, isAdmin: boolean): ValidationError | null {
  if (m.playerA === m.playerB) return "self_match";
  return (
    validateSetScore(m.bestOf, m.setsA, m.setsB) ??
    validateGames(m.setsA, m.setsB, m.games) ??
    validatePlayedOn(m.playedOn, today, isAdmin)
  );
}

/** Score buttons for the logger: "I won" and "[Opponent] won" groups, from the submitter's side. */
export function scoreOptions(bestOf: BestOf): { iWon: [number, number][]; theyWon: [number, number][] } {
  const need = gamesToWin(bestOf);
  const iWon: [number, number][] = [];
  for (let lose = 0; lose < need; lose++) iWon.push([need, lose]);
  return { iWon, theyWon: iWon.map(([w, l]) => [l, w]) };
}
