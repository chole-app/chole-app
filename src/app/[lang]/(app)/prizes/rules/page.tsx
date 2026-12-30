import { Check } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { Num } from "@/components/num";
import { PageLoader } from "@/components/ping-pong-loader";
import { activeMonth, type CompetitionRules, rulesFor } from "@/lib/competition";
import { clubToday, nextMonth } from "@/lib/dates";
import { competitionPage } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getClubRules } from "@/server/queries";

export const metadata: Metadata = { title: "Prize rules" };

// The rules, written from the current settings, so they always match how points are counted.
export default function CompetitionRulesPage() {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Rules />
    </Suspense>
  );
}

async function Rules() {
  const [{ t }, { config }, { disputeHours }] = await Promise.all([getT(), competitionPage(), getClubRules()]);
  const c = t.competition;
  const r = c.rules;
  const today = clubToday();
  const month = activeMonth(today, config);
  const now = rulesFor(month, config);
  const scoringOf = (x: CompetitionRules): [number, string][] => [
    [x.match_points, r.match],
    [x.win_points, r.win],
    [x.first_opponent_points, r.first],
    [x.first_ever_points, r.everFirst],
    [x.week_opponent_points, r.weekFirst],
    [x.week_points, r.week],
    [x.upset_points, r.upset(x.upset_gap)],
    [x.upset_win_points, r.upsetWin(x.upset_gap)],
  ];
  const limitsOf = (x: CompetitionRules) => [r.weekly(x.weekly_limit), r.opponent(x.opponent_limit)];
  const scoring = scoringOf(now);
  // Changes made this month start on the 1st of the next one: tell the players before.
  const coming = rulesFor(nextMonth(month), config);
  const changes = [
    ...scoringOf(coming)
      .filter(([n, text], i) => n !== scoring[i][0] || (n > 0 && text !== scoring[i][1]))
      .map(([n, text]) => (n > 0 ? `+${n} ${text}` : `${r.stops} ${text}`)),
    ...limitsOf(coming).filter((text, i) => text !== limitsOf(now)[i]),
  ];
  const upset = now.upset_points > 0;
  const upsetWin = now.upset_win_points > 0;
  // Given even when the match is over a limit.
  const always = [
    ...(now.first_ever_points > 0 ? [c.part.everFirst] : []),
    ...(now.week_opponent_points > 0 ? [c.part.weekFirst] : []),
    ...(upset ? [c.part.upset] : []),
    ...(upsetWin ? [c.part.upsetWin] : []),
  ];
  const lists: [string, string[]][] = [
    [r.limits, [...limitsOf(now), ...(always.length ? [r.always(always.join(", "))] : []), r.weeks]],
    [
      r.more,
      [
        r.reset,
        ...(disputeHours > 0 ? [r.hold(disputeHours)] : []),
        r.monthlyCap,
        c.staff,
        r.ties,
        ...(upset || upsetWin ? [r.ratings] : []),
        r.separate,
      ],
    ],
  ];
  return (
    <div className="space-y-6">
      <BackButton fallback="/prizes" />
      <div>
        <h1 className="text-xl font-bold">{c.title}</h1>
        <p className="text-sm text-muted-foreground">{c.howItWorks}</p>
      </div>
      <section className="space-y-2">
        <h2 className="font-semibold">{r.prizes}</h2>
        <p className="text-[0.9375rem] leading-relaxed">{r.prizesBody}</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">{r.score}</h2>
        <ul className="divide-y rounded-xl border bg-card">
          {scoring
            .filter(([n]) => n > 0)
            .map(([n, text]) => (
              <li key={text} className="flex items-baseline gap-3 px-3.5 py-2 text-[0.9375rem]">
                <Num className="w-8 shrink-0 text-lg font-bold text-win">+{n}</Num>
                <span>{text}</span>
              </li>
            ))}
        </ul>
      </section>
      {(changes.length > 0 ? [[r.changes(t.months[Number(nextMonth(month).slice(5)) - 1]), changes] as [string, string[]], ...lists] : lists).map(([title, items]) => (
        <section key={title} className="space-y-2">
          <h2 className="font-semibold">{title}</h2>
          <ul className="space-y-2 text-[0.9375rem]">
            {items.map((x) => (
              <li key={x} className="flex gap-2">
                <Check className="mt-1 size-4 shrink-0 text-win" aria-hidden />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <Link href="/prizes/terms" className="inline-block text-sm text-muted-foreground underline underline-offset-2">
        {c.terms}
      </Link>
    </div>
  );
}
