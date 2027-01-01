import { CircleCheck, Gift, Swords } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { monthName } from "@/components/competition";
import { PageLoader } from "@/components/ping-pong-loader";
import { Button } from "@/components/ui/button";
import { evaluatePrize, type StorePrize, weekOfMonth } from "@/lib/competition";
import { clubToday } from "@/lib/dates";
import { formatDay } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { competitionPage, getPrizeStoreData } from "@/server/competition";
import { getT } from "@/server/i18n";
import { PrizeStoreClient } from "./prize-store-client";

export const metadata: Metadata = { title: "Prizes" };

export default function CompetitionPage() {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Competition />
    </Suspense>
  );
}

async function Competition() {
  const [{ t, locale }, { me, admin, config }] = await Promise.all([getT(), competitionPage()]);
  const c = t.competition;
  const data = await getPrizeStoreData(config, me);
  const { currentMonth, today, thisMonthScore, isStaff } = data;

  if (!admin && currentMonth < config.first_month) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{c.title}</h1>
        <div className="space-y-3 rounded-xl border bg-card p-6 text-center">
          <Gift className="mx-auto size-8 text-accent" aria-hidden />
          <p className="font-medium">{c.startsIn(monthName(t, config.first_month))}</p>
          <Button asChild>
            <Link href="/prizes/rules">{c.howItWorks}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const thisWeek = thisMonthScore?.weeks.find((w) => w.week === weekOfMonth(today));
  // Worked out here, so that prize costs and the budget never reach the browser.
  const storePrizes = data.prizes.map((p): StorePrize => ({
    id: p.id,
    nameEn: p.nameEn,
    nameHe: p.nameHe,
    descriptionEn: p.descriptionEn,
    descriptionHe: p.descriptionHe,
    pointsCost: p.pointsCost,
    perUserMonthLimit: p.perUserMonthLimit,
    perUserYearLimit: p.perUserYearLimit,
    perUserLifetimeLimit: p.perUserLifetimeLimit,
    imageUrl: p.imageUrl,
    ev: evaluatePrize(p, {
      month: currentMonth,
      budgetRemaining: data.budgetRemaining,
      monthlyUsed: data.monthlyUsed[p.id] ?? 0,
      userMonthUsed: data.userMonthUsed[p.id] ?? 0,
      userYearUsed: data.userYearUsed[p.id] ?? 0,
      userLifetimeUsed: data.userLifetimeUsed[p.id] ?? 0,
      balance: data.balance,
      pending: data.pendingPoints,
      isStaff,
      loggedIn: !!me,
    }),
  }));
  // A prize waiting for pickup goes above the store, so that its voucher is easy to find at the club.
  const waiting = data.myRedemptions.some((x) => x.status === "pending");
  const redemptions = data.myRedemptions.length > 0 && (
    <section className="space-y-2.5">
      <h2 className="font-semibold">{c.redemptions.heading}</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm">
        {data.myRedemptions.map((x) => (
          <li key={x.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate font-medium">{locale === "he" ? x.prizeNameHe : x.prizeNameEn}</p>
              <p className="text-xs text-muted-foreground">
                {formatDay(t, clubToday(new Date(x.redeemedAt)))} · <span className="tabular-nums">{c.store.pointsCost(x.pointsCost)}</span>
              </p>
              {x.status === "pending" && <p className="mt-0.5 text-xs font-medium">{c.redemptions.pending}</p>}
            </div>
            {x.status === "pending" ? (
              <Button asChild size="sm" className="shrink-0">
                <Link href={`/prizes/voucher/${x.id}`}>{c.voucher.open}</Link>
              </Button>
            ) : (
              <span
                className={cn(
                  "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                  x.status === "delivered" ? "bg-win/15 text-win" : "bg-secondary text-muted-foreground",
                )}
              >
                {c.redemptions[x.status]}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold">{c.title}</h1>
        <p className="text-sm text-muted-foreground">{c.description}</p>
      </div>

      {currentMonth < config.first_month && (
        <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm">
          {c.preview(monthName(t, config.first_month))}
        </p>
      )}

      {me && (
        <section className="space-y-3 rounded-2xl bg-primary p-4 text-primary-foreground">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="text-sm opacity-75">{c.yourPoints}</p>
              <p className="text-4xl leading-none font-bold tabular-nums">{data.totalPoints}</p>
            </div>
            <dl className="flex gap-5 text-sm">
              <div>
                <dt className="opacity-75">{c.earnedPoints}</dt>
                <dd className="font-semibold tabular-nums">{data.earnedPoints}</dd>
              </div>
              <div>
                <dt className="opacity-75">{c.spentPoints}</dt>
                <dd className="font-semibold tabular-nums">{data.spentPoints}</dd>
              </div>
              <div>
                <dt className="opacity-75">{c.thisMonthPoints}</dt>
                <dd className="font-semibold tabular-nums">{thisMonthScore?.points ?? 0}</dd>
              </div>
            </dl>
          </div>
          <div className="space-y-1.5 border-t border-primary-foreground/15 pt-3 text-sm">
            {data.pendingPoints > 0 && <p>{c.pendingPoints(data.pendingPoints)}</p>}
            <p className="flex items-center gap-2 [&_svg]:size-4.5 [&_svg]:shrink-0 [&_svg]:text-accent">
              <CircleCheck aria-hidden />
              {data.earnedPoints === 0
                ? c.notPlayed
                : c.thisWeek(new Set(thisWeek?.matches.map((m) => m.opponentId)).size)}
            </p>
            <p className="text-xs opacity-75">{c.neverExpire}</p>
            {isStaff && <p className="text-xs opacity-75">{c.youAreStaff}</p>}
          </div>
        </section>
      )}

      <div className="flex gap-2">
        {me && (
          <Button asChild className="flex-1">
            <Link href="/prizes/points">{c.myPoints}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="flex-1">
          <Link href="/prizes/rules">{c.howItWorks}</Link>
        </Button>
      </div>
      {me && (
        <Button asChild variant="outline" className="-mt-4 w-full">
          <Link href="/prizes/opponents">
            <Swords className="size-4" aria-hidden />
            {c.next.title}
          </Link>
        </Button>
      )}

      {waiting && redemptions}

      <section className="space-y-2.5">
        <h2 className="font-semibold">{c.store.heading}</h2>
        <PrizeStoreClient prizes={storePrizes} points={data.totalPoints} />
      </section>

      {!waiting && redemptions}

      <p className="text-sm text-muted-foreground">{c.staff}</p>
      <Link href="/prizes/terms" className="inline-block text-sm text-muted-foreground underline underline-offset-2">
        {c.terms}
      </Link>
    </div>
  );
}
