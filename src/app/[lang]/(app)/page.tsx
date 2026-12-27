import { AppLink as Link } from "@/components/app-link";
import { Suspense } from "react";
import { TodayBar } from "@/components/at-the-club";
import { HighlightsStrip } from "@/components/highlights";
import { LadderList } from "@/components/ladder";
import { RankMoved } from "@/components/rank-moved";
import { PageLoader } from "@/components/ping-pong-loader";
import { Skeleton } from "@/components/ui/skeleton";
import {
  dayOfMonth,
  monthEnd,
  monthOf,
  monthStart,
  prevMonth,
  prevWeekStart,
  weekEnd,
  weekdayOf,
} from "@/lib/dates";
import { monthHighlights } from "@/lib/rating/awards";
import { getMe } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getPresentOrNone } from "@/server/presence";
import { countAwaitingMe, getToday, getLadder, replayPlayers } from "@/server/queries";

export default async function LadderPage() {
  const { t } = await getT();
  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold">{t.ladder.title}</h1>
        <Link href="/how-it-works" className="text-xs text-muted-foreground underline underline-offset-4">
          {t.ladder.howItWorks}
        </Link>
      </div>
      <Suspense fallback={null}>
        <RankMoved />
      </Suspense>
      <Suspense fallback={<LadderSkeleton />}>
        <Ladder />
      </Suspense>
    </div>
  );
}

async function Ladder() {
  const meP = getMe();
  const [{ t, locale }, data, me, day, awaiting, present] = await Promise.all([
    getT(),
    getLadder(),
    meP,
    getToday(),
    meP.then((m) => (m && m.status === "active" ? countAwaitingMe(m.id) : 0)),
    // Who is at the club: only for logged-in players.
    meP.then((m) => (m?.status === "active" ? getPresentOrNone() : null)),
  ]);
  const month = monthOf(data.today);
  const hl = monthHighlights(data.result, replayPlayers(data.players), month, { excludeDeactivated: true });
  const [y, m] = month.split("-").map(Number);

  const lastWeekStart = prevWeekStart(data.today);
  const lastWeekEnd = weekEnd(lastWeekStart);
  const showWeeklyBanner =
    weekdayOf(data.today) === 0 &&
    data.rated.some((match) => match.playedOn >= lastWeekStart && match.playedOn <= lastWeekEnd);

  const lastMonth = prevMonth(month);
  const lastMonthStart = monthStart(lastMonth);
  const lastMonthEnd = monthEnd(lastMonth);
  const showMonthlyBanner =
    dayOfMonth(data.today) === 1 &&
    data.rated.some((match) => match.playedOn >= lastMonthStart && match.playedOn <= lastMonthEnd);

  return (
    <>
      {awaiting > 0 && (
        <Link
          href="/matches"
          className="flex items-center justify-between rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm font-medium text-destructive"
        >
          {t.matches.awaitingBanner(awaiting)}
          <span aria-hidden className="rtl:rotate-180">→</span>
        </Link>
      )}
      {showMonthlyBanner && (
        <Link
          href={`/review?period=month&m=${lastMonth}`}
          className="flex items-center justify-between rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-medium"
        >
          {t.review.monthlyBanner}
          <span aria-hidden className="text-accent rtl:rotate-180">→</span>
        </Link>
      )}
      {showWeeklyBanner && (
        <Link
          href={`/review?period=week&d=${lastWeekStart}`}
          className="flex items-center justify-between rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-medium"
        >
          {t.review.weeklyBanner}
          <span aria-hidden className="text-accent rtl:rotate-180">→</span>
        </Link>
      )}
      {present ? (
        <TodayBar matches={day.matches.length} initial={present} />
      ) : day.matches.length > 0 && (
        <Link
          href="/today"
          className="flex items-center justify-between rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-medium"
        >
          {t.today.banner(day.matches.length)}
          <span aria-hidden className="text-accent rtl:rotate-180">→</span>
        </Link>
      )}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {t.highlights.title} · {t.months[m - 1]} {y}
          </h2>
          <Link href="/review" className="text-xs text-muted-foreground underline underline-offset-4">
            {t.review.reviewLink}
          </Link>
        </div>
        <HighlightsStrip hl={hl} byId={data.byId} t={t} locale={locale} />
      </section>
      <LadderList ladder={data.ladder} byId={data.byId} t={t} locale={locale} meId={me?.id} rules={data.result.rules} />
    </>
  );
}

function LadderSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <PageLoader className="h-[480px]" />
    </div>
  );
}
