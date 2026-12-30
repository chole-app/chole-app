import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { PageLoader } from "@/components/ping-pong-loader";
import { PlayerAvatar } from "@/components/player-avatar";
import { activeMonth, rulesFor, weekOfMonth } from "@/lib/competition";
import { clubToday, monthOf } from "@/lib/dates";
import { nameIn } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { competitionPage, getMonthPoints, getNextMatchPoints } from "@/server/competition";
import { getT } from "@/server/i18n";

export const metadata: Metadata = { title: "Who to play" };

// The points my next match would give against each player, most first.
export default function OpponentsPage() {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Opponents />
    </Suspense>
  );
}

async function Opponents() {
  const [{ t, locale }, { me, config }] = await Promise.all([getT(), competitionPage()]);
  const next = await getNextMatchPoints(me);
  if (!me || !next) redirect("/prizes");
  const c = t.competition;
  const n = c.next;
  const today = clubToday();
  const month = activeMonth(today, config);
  const rules = rulesFor(month, config);
  const weeks = month === monthOf(today) ? (await getMonthPoints(month, config)).scores[me.id]?.weeks : undefined;
  const left = Math.max(0, rules.weekly_limit - (weeks?.find((w) => w.week === weekOfMonth(today))?.counted ?? 0));

  return (
    <div className="space-y-4">
      <BackButton fallback="/prizes" />
      <div>
        <h1 className="text-xl font-bold">{n.title}</h1>
        <p className="text-sm text-muted-foreground">{n.intro}</p>
      </div>
      <div className="space-y-1 rounded-2xl bg-primary px-4 py-3 text-sm text-primary-foreground">
        <p className="font-medium">{c.leftThisWeek(left, rules.week_opponent_points > 0)}</p>
        {next.weekBonus > 0 && <p className="opacity-80">{n.weekBonus(next.weekBonus)}</p>}
      </div>
      {next.opponents.length === 0 ? (
        <p className="text-sm text-muted-foreground">{n.empty}</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {next.opponents.map((x) => {
            const p = next.byId[x.opponentId];
            const name = nameIn(p, locale);
            const higher = [...x.parts, ...x.winParts].some((part) => part.kind === "upset" || part.kind === "upsetWin");
            return (
              <li key={p.id}>
                <Link href={`/players/${p.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
                  <PlayerAvatar id={p.id} name={name} url={p.avatarUrl} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{name}</p>
                    <p className="text-xs leading-snug text-muted-foreground">
                      {n.lastMet[x.lastMet]}
                      {higher && <> · {n.higher}</>}
                      {x.loss > 0 && x.loss < x.win && <span className="block">{n.evenLoss(x.loss)}</span>}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "min-w-14 shrink-0 rounded-lg px-2 py-1 text-center leading-tight",
                      x.win > 0 ? "bg-accent/15" : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {x.loss < x.win && <span className="block text-[0.6875rem]">{n.upTo}</span>}
                    <span className="block text-lg leading-tight font-bold tabular-nums">{x.win}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{n.note}</p>
    </div>
  );
}
