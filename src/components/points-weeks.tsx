import { CalendarCheck } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { Score } from "@/components/score";
import type { Score as MonthScore } from "@/lib/competition";
import { dayOfMonth, monthEnd } from "@/lib/dates";
import { type Dict, formatDay, type Locale, nameIn } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { PublicPlayer } from "@/server/queries";

/** Where a player's points in a month came from, match by match. `self`: the reasons speak to the player ("rated above you"). */
export function PointsWeeks({
  t,
  locale,
  month,
  score,
  byId,
  self,
}: {
  t: Dict;
  locale: Locale;
  month: string;
  score: MonthScore | undefined;
  byId: Record<string, PublicPlayer>;
  self: boolean;
}) {
  const c = t.competition;
  const part = self ? c.part : c.partOf;
  const lastDay = dayOfMonth(monthEnd(month));
  return (
    <>
      {!score && <p className="text-muted-foreground">{c.noPoints}</p>}
      {score?.weeks.toReversed().map((w) => (
        <section key={w.week} className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              {c.week(w.week + 1)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                <Num>{`${w.week * 7 + 1}–${w.week === 3 ? lastDay : w.week * 7 + 7}`}</Num>
              </span>
            </h2>
            <Num className="font-semibold text-win">+{w.points}</Num>
          </div>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {w.matches.toReversed().map((m) => {
              const o = byId[m.opponentId];
              const name = o ? nameIn(o, locale) : "?";
              return (
                <li key={m.matchId}>
                  <Link href={`/matches/${m.matchId}`} className="flex gap-2.5 px-3 py-2.5 hover:bg-muted/50">
                    <PlayerAvatar id={m.opponentId} name={name} url={o?.avatarUrl ?? null} size={32} className={m.points === 0 ? "opacity-60" : ""} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className={cn("text-[0.9375rem] leading-snug font-medium", m.points === 0 && "text-muted-foreground")}>
                        {m.won ? c.win : c.loss} <Score winner={m.setsFor} loser={m.setsAgainst} /> · {name}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatDay(t, m.playedOn)}</p>
                      {m.points === 0 && <p className="text-sm leading-snug">{c.next.lastMet.thisWeek}</p>}
                      {m.parts.length > 0 && (
                        <p className="flex flex-wrap gap-1">
                          {m.parts.map((x) => (
                            <span key={x.kind} className="rounded-md bg-secondary px-1.5 py-0.5 text-xs">
                              {part[x.kind]} <Num>+{x.points}</Num>
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    <Num className={cn("font-semibold", !m.points && "text-muted-foreground")}>{m.points ? `+${m.points}` : 0}</Num>
                  </Link>
                </li>
              );
            })}
            {w.bonus > 0 && (
              <li className="flex items-center gap-2.5 px-3 py-2.5">
                <span className="flex w-8 justify-center">
                  <CalendarCheck className="size-5" aria-hidden />
                </span>
                <span className="flex-1 text-[0.9375rem] font-medium">{c.played}</span>
                <Num className="font-semibold">+{w.bonus}</Num>
              </li>
            )}
          </ul>
        </section>
      ))}
    </>
  );
}
