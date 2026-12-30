import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { monthName } from "@/components/competition";
import { Num } from "@/components/num";
import { PageLoader } from "@/components/ping-pong-loader";
import { PlayerAvatar } from "@/components/player-avatar";
import { Score } from "@/components/score";
import { Button } from "@/components/ui/button";
import { clubToday, dayOfMonth, isIsoMonth, monthEnd, monthOf, nextMonth, prevMonth } from "@/lib/dates";
import { formatDay, nameIn } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { competitionPage, getMonthPoints } from "@/server/competition";
import { getT } from "@/server/i18n";

export const metadata: Metadata = { title: "Prize points" };

// Where a player's points came from, match by match. ?p= another player (default: me), ?m=YYYY-MM.
export default function CompetitionPointsPage({ searchParams }: PageProps<"/[lang]/competition/points">) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Points searchParams={searchParams} />
    </Suspense>
  );
}

async function Points({ searchParams }: { searchParams: PageProps<"/[lang]/competition/points">["searchParams"] }) {
  const [{ t, locale }, { me, admin, config }, sp] = await Promise.all([getT(), competitionPage(), searchParams]);
  const c = t.competition;
  const current = monthOf(clubToday());
  const asked = typeof sp.m === "string" && isIsoMonth(sp.m) && sp.m < current ? sp.m : current;
  const month = !admin && asked < config.first_month ? current : asked;
  const id = typeof sp.p === "string" ? sp.p : me?.id;
  const { scores, byId } = await getMonthPoints(month, config);
  const p = id ? byId[id] : undefined;
  if (!p) redirect("/competition");
  const s = scores[p.id];
  const lastDay = dayOfMonth(monthEnd(month));

  const Prev = locale === "he" ? ChevronRight : ChevronLeft;
  const Next = locale === "he" ? ChevronLeft : ChevronRight;
  const canGoBack = admin || prevMonth(month) >= config.first_month;
  const href = (m: string) => {
    const params = new URLSearchParams();
    if (m !== current) params.set("m", m);
    if (p.id !== me?.id) params.set("p", p.id);
    const qs = params.toString();
    return qs ? `/competition/points?${qs}` : "/competition/points";
  };

  return (
    <div className="space-y-5">
      <BackButton fallback="/competition" />
      <div className="flex items-center gap-2">
        {canGoBack ? (
          <Button asChild variant="ghost" size="icon" aria-label={c.prevMonth}>
            <Link href={href(prevMonth(month))}>
              <Prev className="size-5" />
            </Link>
          </Button>
        ) : (
          <span className="size-9" />
        )}
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate text-xl font-bold">{p.id === me?.id ? c.myPoints : c.pointsOf(nameIn(p, locale))}</h1>
          <p className="text-sm text-muted-foreground">
            {monthName(t, month)}
            {s && <> · {c.pointsN(s.points)}</>}
          </p>
        </div>
        {month >= current ? (
          <span className="size-9" />
        ) : (
          <Button asChild variant="ghost" size="icon" aria-label={c.nextMonth}>
            <Link href={href(nextMonth(month))}>
              <Next className="size-5" />
            </Link>
          </Button>
        )}
      </div>
      {!s && <p className="text-muted-foreground">{c.noPoints}</p>}
      {s?.weeks.toReversed().map((w) => (
        <section key={w.week} className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-semibold">
              {c.week(w.week + 1)}{" "}
              <span className="text-xs font-normal text-muted-foreground">
                <Num>{`${w.week * 7 + 1}–${w.week === 3 ? lastDay : w.week * 7 + 7}`}</Num> · {c.counted(w.counted, config.weekly_limit)}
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
                    <PlayerAvatar id={m.opponentId} name={name} url={o?.avatarUrl ?? null} size={32} className={m.skipped ? "opacity-60" : ""} />
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className={cn("text-[0.9375rem] leading-snug font-medium", m.skipped && "text-muted-foreground")}>
                        {m.won ? c.win : c.loss} <Score winner={m.setsFor} loser={m.setsAgainst} /> · {name}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatDay(t, m.playedOn)}</p>
                      {m.skipped && (
                        <p className="text-sm leading-snug">
                          {m.skipped === "week" ? c.skipped.week(config.weekly_limit) : c.skipped.opponent(config.opponent_limit)}
                          {m.points > 0 && <>. {c.bonusStill}</>}
                        </p>
                      )}
                      {m.parts.length > 0 && (
                        <p className="flex flex-wrap gap-1">
                          {m.parts.map((x) => (
                            <span key={x.kind} className="rounded-md bg-secondary px-1.5 py-0.5 text-xs">
                              {c.part[x.kind]} <Num>+{x.points}</Num>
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
    </div>
  );
}
