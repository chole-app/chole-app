import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  addDays,
  clubToday,
  dayOfMonth,
  isIsoDate,
  isIsoMonth,
  monthEnd,
  monthOf,
  monthStart,
  nextMonth,
  prevMonth,
  prevWeekStart,
  weekEnd,
  weekStart,
} from "@/lib/dates";
import { dictFor, isLocale } from "@/lib/i18n";
import { buildReview, type ReviewKind } from "@/lib/rating/review";
import type { ReviewPayload, ReviewPlayerInfo } from "@/lib/review-image";
import { previewMetadata } from "@/lib/site";
import { getT } from "@/server/i18n";
import { getRatings, replayPlayers, toRated } from "@/server/queries";
import { ReviewClient } from "./review-client";

export async function generateMetadata({ params }: PageProps<"/[lang]/review">): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "he";
  const t = dictFor(locale);
  return previewMetadata(locale, {
    title: t.review.title,
    description: t.review.description,
    path: "/review",
  });
}

export default function ReviewPage({ searchParams }: PageProps<"/[lang]/review">) {
  return (
    <Suspense fallback={<Skeleton className="h-[680px] rounded-2xl" />}>
      <Review searchParams={searchParams} />
    </Suspense>
  );
}

async function Review({ searchParams }: { searchParams: PageProps<"/[lang]/review">["searchParams"] }) {
  const sp = await searchParams;
  await connection();

  const today = clubToday();
  const currentWeek = weekStart(today);
  const currentMonth = monthOf(today);

  const kind: ReviewKind =
    sp.period === "month"
      ? "month"
      : sp.period === "week"
        ? "week"
        : dayOfMonth(today) === 1
          ? "month"
          : "week";

  let start: string;
  let end: string;
  let prevHref: string;
  let nextHref: string | null;
  let sharePath: string;

  if (kind === "month") {
    const rawM = typeof sp.m === "string" && isIsoMonth(sp.m) ? sp.m : prevMonth(currentMonth);
    const m = rawM > currentMonth ? currentMonth : rawM;
    start = monthStart(m);
    end = monthEnd(m);
    prevHref = `/review?period=month&m=${prevMonth(m)}`;
    nextHref = m < currentMonth ? `/review?period=month&m=${nextMonth(m)}` : null;
    sharePath = `/review?period=month&m=${m}`;
  } else {
    const rawD = typeof sp.d === "string" && isIsoDate(sp.d) ? weekStart(sp.d) : prevWeekStart(today);
    const w = rawD > currentWeek ? currentWeek : rawD;
    start = w;
    end = weekEnd(w);
    prevHref = `/review?period=week&d=${addDays(w, -7)}`;
    nextHref = w < currentWeek ? `/review?period=week&d=${addDays(w, 7)}` : null;
    sharePath = `/review?period=week&d=${w}`;
  }

  const [{ t }, r] = await Promise.all([getT(), getRatings()]);
  const review = buildReview(
    r.result,
    replayPlayers(r.players),
    r.rated.map(toRated),
    { kind, start, end, today },
  );

  // Only serialize players referenced in the review card.
  const referenced = new Set<string>();
  const addId = (id?: string | null) => {
    if (id) referenced.add(id);
  };
  addId(review.highlights.mostImproved?.playerId);
  addId(review.highlights.mostActive?.playerId);
  addId(review.highlights.giantKiller?.playerId);
  addId(review.highlights.giantKiller?.opponentId);
  for (const row of review.topLadder) addId(row.playerId);
  for (const m of review.topMovers) addId(m.playerId);
  for (const s of review.hotStreaks) addId(s.playerId);

  const players: Record<string, ReviewPlayerInfo> = {};
  for (const id of referenced) {
    const p = r.byId[id];
    if (p) {
      players[id] = {
        id: p.id,
        displayName: p.displayName,
        displayNameHe: p.displayNameHe,
        avatarUrl: p.avatarUrl,
      };
    }
  }

  const payload: ReviewPayload = { review, players };
  const weekHref = `/review?period=week&d=${prevWeekStart(today)}`;
  const monthHref = `/review?period=month&m=${prevMonth(currentMonth)}`;

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold">{t.review.title}</h1>
      </div>
      <ReviewClient
        payload={payload}
        prevHref={prevHref}
        nextHref={nextHref}
        weekHref={weekHref}
        monthHref={monthHref}
        sharePath={sharePath}
      />
    </div>
  );
}
