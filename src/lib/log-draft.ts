// The log screen's half-filled form, as query params, so a reload keeps it (see url-state.ts).
//   ?opp=<player id>&bo=5&s=3-1&d=2026-12-15&gs=1&g=11-9_8-11_11-7_11-5

import { addDays, isIsoDate } from "./dates";
import { type BestOf, MAX_BACKDATE_DAYS } from "./validation/match";

export interface DraftScore {
  bestOf: BestOf;
  score: [number, number] | null;
  games: { me: string; opp: string }[];
  showGames: boolean;
  playedOn: string;
}

export const DRAFT_KEYS = ["bo", "s", "d", "gs", "g"] as const;

const isBestOf = (n: number): n is BestOf => n === 3 || n === 5 || n === 7;
const pts = (s: string | undefined) => (s && /^\d{1,2}$/.test(s) ? s : "");

export function encodeDraft(v: DraftScore, defaults: { bestOf: BestOf; today: string }): Record<string, string | null> {
  const anyGame = v.games.some((g) => g.me !== "" || g.opp !== "");
  return {
    bo: v.bestOf === defaults.bestOf ? null : String(v.bestOf),
    s: v.score ? `${v.score[0]}-${v.score[1]}` : null,
    d: v.playedOn === defaults.today ? null : v.playedOn,
    gs: v.showGames ? "1" : null,
    g: anyGame ? v.games.map((g) => `${g.me}-${g.opp}`).join("_") : null,
  };
}

/** Anything malformed falls back to the defaults; the server validates the final match anyway. */
export function decodeDraft(
  get: (key: string) => string | null,
  defaults: { bestOf: BestOf; today: string },
): DraftScore {
  const bo = Number(get("bo"));
  const bestOf = isBestOf(bo) ? bo : defaults.bestOf;
  const m = /^(\d)-(\d)$/.exec(get("s") ?? "");
  const need = (bestOf + 1) / 2;
  const score: [number, number] | null =
    m && Math.max(+m[1], +m[2]) === need && Math.min(+m[1], +m[2]) < need ? [+m[1], +m[2]] : null;
  const minDay = addDays(defaults.today, -MAX_BACKDATE_DAYS);
  const d = get("d") ?? "";
  const playedOn = isIsoDate(d) && d <= defaults.today && d >= minDay ? d : defaults.today;
  const total = score ? score[0] + score[1] : 0;
  const raw = (get("g") ?? "").split("_");
  const games = Array.from({ length: total }, (_, i) => {
    const [me, opp] = (raw[i] ?? "").split("-");
    return { me: pts(me), opp: pts(opp) };
  });
  return { bestOf, score, games, showGames: get("gs") === "1" && score !== null, playedOn };
}
