import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { monthName } from "@/components/competition";
import { PageLoader } from "@/components/ping-pong-loader";
import { PointsWeeks } from "@/components/points-weeks";
import { Button } from "@/components/ui/button";
import { clubToday, isIsoMonth, monthOf, nextMonth, prevMonth } from "@/lib/dates";
import { nameIn } from "@/lib/i18n";
import { competitionPage, getMonthPoints } from "@/server/competition";
import { getT } from "@/server/i18n";

export const metadata: Metadata = { title: "Prize points" };

// Where a player's points came from, match by match. ?p= another player (default: me), ?m=YYYY-MM.
export default function CompetitionPointsPage({ searchParams }: PageProps<"/[lang]/prizes/points">) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Points searchParams={searchParams} />
    </Suspense>
  );
}

async function Points({ searchParams }: { searchParams: PageProps<"/[lang]/prizes/points">["searchParams"] }) {
  const [{ t, locale }, { me, admin, config }, sp] = await Promise.all([getT(), competitionPage(), searchParams]);
  const c = t.competition;
  const current = monthOf(clubToday());
  const asked = typeof sp.m === "string" && isIsoMonth(sp.m) && sp.m < current ? sp.m : current;
  const month = !admin && asked < config.first_month ? current : asked;
  const id = typeof sp.p === "string" ? sp.p : me?.id;
  const { scores, byId } = await getMonthPoints(month, config);
  const p = id ? byId[id] : undefined;
  if (!p) redirect("/prizes");
  const s = scores[p.id];

  const Prev = locale === "he" ? ChevronRight : ChevronLeft;
  const Next = locale === "he" ? ChevronLeft : ChevronRight;
  const canGoBack = admin || prevMonth(month) >= config.first_month;
  const href = (m: string) => {
    const params = new URLSearchParams();
    if (m !== current) params.set("m", m);
    if (p.id !== me?.id) params.set("p", p.id);
    const qs = params.toString();
    return qs ? `/prizes/points?${qs}` : "/prizes/points";
  };

  return (
    <div className="space-y-5">
      <BackButton fallback="/prizes" />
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
      <PointsWeeks t={t} locale={locale} month={month} score={s} byId={byId} self={p.id === me?.id} />
    </div>
  );
}
