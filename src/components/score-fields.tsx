"use client";

import { addDays } from "@/lib/dates";
import { type BestOf, BEST_OF, type GameScore, MAX_BACKDATE_DAYS, scoreOptions } from "@/lib/validation/match";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { PlayerAvatar } from "./player-avatar";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

export interface ScoreValue {
  bestOf: BestOf;
  /** [mine, theirs] */
  score: [number, number] | null;
  games: { me: string; opp: string }[];
  showGames: boolean;
  playedOn: string;
}

interface Side {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export function ScoreFields({
  value,
  onChange,
  me,
  opponent,
  today,
  minDate,
  thirdPerson = false,
}: {
  value: ScoreValue;
  onChange: (v: ScoreValue) => void;
  me: Side;
  opponent: Side;
  today: string;
  /** Earliest allowed date; players get 7 days. */
  minDate?: string;
  /** Admin view: label both groups "<name> won" instead of "I won". */
  thirdPerson?: boolean;
}) {
  const { t } = useT();
  const set = (patch: Partial<ScoreValue>) => onChange({ ...value, ...patch });
  const opts = scoreOptions(value.bestOf);
  const gameCount = value.score ? value.score[0] + value.score[1] : 0;
  const min = minDate ?? addDays(today, -MAX_BACKDATE_DAYS);

  const scoreGroup = (label: string, side: Side, list: [number, number][]) => (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        <PlayerAvatar id={side.id} name={side.name} url={side.avatarUrl} size={24} />
        {label}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {list.map(([a, b]) => {
          const active = value.score?.[0] === a && value.score?.[1] === b;
          // Show the winner's games first: "3-1".
          const w = Math.max(a, b);
          const l = Math.min(a, b);
          return (
            <button
              key={`${a}-${b}`}
              type="button"
              onClick={() => set({ score: [a, b], games: resizeGames(value.games, a + b) })}
              className={cn(
                "h-12 rounded-lg border text-lg font-semibold tabular-nums transition",
                active ? "border-accent bg-accent text-accent-foreground" : "bg-card hover:bg-muted",
              )}
              aria-pressed={active}
            >
              <span dir="ltr">
                {w}-{l}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label>{t.log.format}</Label>
        <div className="grid grid-cols-3 gap-2" role="radiogroup">
          {BEST_OF.map((bo) => (
            <button
              key={bo}
              type="button"
              role="radio"
              aria-checked={value.bestOf === bo}
              onClick={() => set({ bestOf: bo, score: null, games: [] })}
              className={cn(
                "h-10 rounded-lg border text-sm",
                value.bestOf === bo ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {t.log.bestOf(bo)}
            </button>
          ))}
        </div>
      </div>

      {scoreGroup(thirdPerson ? t.log.theyWon(me.name) : t.log.iWon, me, opts.iWon)}
      {scoreGroup(t.log.theyWon(opponent.name), opponent, opts.theyWon)}

      {value.score && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={value.showGames}
              onChange={(e) => set({ showGames: e.target.checked, games: resizeGames(value.games, gameCount) })}
              className="size-4 accent-[var(--accent)]"
            />
            {t.log.gamePoints} <span className="text-muted-foreground">({t.common.optional})</span>
          </label>
          {value.showGames && (
            <div className="space-y-2 rounded-lg border bg-card p-3">
              <div className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2 text-xs text-muted-foreground">
                <span />
                <span className="truncate text-center">{me.name}</span>
                <span className="truncate text-center">{opponent.name}</span>
              </div>
              {value.games.map((g, i) => (
                <div key={i} className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2">
                  <span className="text-sm">{t.log.game(i + 1)}</span>
                  {(["me", "opp"] as const).map((k) => (
                    <Input
                      key={k}
                      inputMode="numeric"
                      dir="ltr"
                      className="h-10 text-center"
                      value={g[k]}
                      onChange={(e) => {
                        const games = value.games.map((x, j) => (j === i ? { ...x, [k]: e.target.value.replace(/\D/g, "").slice(0, 2) } : x));
                        set({ games });
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="played_on">{t.log.date}</Label>
        <div className="flex gap-2">
          {[today, addDays(today, -1)].map((d, i) => (
            <button
              key={d}
              type="button"
              onClick={() => set({ playedOn: d })}
              className={cn(
                "h-10 rounded-lg border px-4 text-sm",
                value.playedOn === d ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {i === 0 ? t.common.today : t.common.yesterday}
            </button>
          ))}
          <Input
            id="played_on"
            type="date"
            dir="ltr"
            min={min}
            max={today}
            value={value.playedOn}
            onChange={(e) => e.target.value && set({ playedOn: e.target.value })}
            className="h-10 flex-1"
          />
        </div>
      </div>
    </div>
  );
}

function resizeGames(games: { me: string; opp: string }[], n: number) {
  return Array.from({ length: n }, (_, i) => games[i] ?? { me: "", opp: "" });
}

/** Game points from the form, or null when not entered / incomplete. */
export function gamesFrom(v: ScoreValue): GameScore[] | null {
  if (!v.showGames || !v.score) return null;
  const filled = v.games.filter((g) => g.me !== "" || g.opp !== "");
  if (filled.length === 0) return null;
  return v.games.map((g) => ({ a: Number(g.me || 0), b: Number(g.opp || 0) }));
}
