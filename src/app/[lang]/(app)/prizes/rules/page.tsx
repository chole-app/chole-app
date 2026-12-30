import { Check } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { Num } from "@/components/num";
import { PageLoader } from "@/components/ping-pong-loader";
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
  const scoring: [number, string][] = [
    [config.match_points, r.match],
    [config.win_points, r.win],
    [config.first_opponent_points, r.first],
    [config.first_ever_points, r.everFirst],
    [config.week_opponent_points, r.weekFirst],
    [config.week_points, r.week],
    [config.upset_points, r.upset(config.upset_gap)],
    [config.upset_win_points, r.upsetWin(config.upset_gap)],
  ];
  const upset = config.upset_points > 0;
  const upsetWin = config.upset_win_points > 0;
  // Given even when the match is over a limit.
  const always = [
    ...(config.first_ever_points > 0 ? [c.part.everFirst] : []),
    ...(config.week_opponent_points > 0 ? [c.part.weekFirst] : []),
    ...(upset ? [c.part.upset] : []),
    ...(upsetWin ? [c.part.upsetWin] : []),
  ];
  const lists: [string, string[]][] = [
    [r.limits, [r.weekly(config.weekly_limit), r.opponent(config.opponent_limit), ...(always.length ? [r.always(always.join(", "))] : []), r.weeks]],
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
      {lists.map(([title, items]) => (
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
