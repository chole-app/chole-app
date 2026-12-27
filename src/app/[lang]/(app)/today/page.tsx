import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { connection } from "next/server";
import { Suspense } from "react";
import { AtTheClub } from "@/components/at-the-club";
import { DayAwards, DayTable } from "@/components/day-board";
import { MatchRow } from "@/components/match-row";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { addDays, clubToday, isIsoDate } from "@/lib/dates";
import { longDay } from "@/lib/i18n";
import { getMe } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getPresentOrNone } from "@/server/presence";
import { getDay, projectedDeltas } from "@/server/queries";

export const metadata: Metadata = { title: "Today" };

// One club day on a phone: the day's table, awards and matches. ?d=YYYY-MM-DD for earlier days.
export default function TodayPage({ searchParams }: PageProps<"/[lang]/today">) {
  return (
    <Suspense fallback={<Skeleton className="h-[600px] rounded-xl" />}>
      <Today searchParams={searchParams} />
    </Suspense>
  );
}

async function Today({ searchParams }: { searchParams: PageProps<"/[lang]/today">["searchParams"] }) {
  const sp = await searchParams;
  await connection(); // "today" is read at request time, never prerendered
  const today = clubToday();
  const asked = typeof sp.d === "string" && isIsoDate(sp.d) && sp.d < today ? sp.d : today;
  const [{ t, locale }, data, me] = await Promise.all([getT(), getDay(asked), getMe()]);
  const projected = projectedDeltas(data, data.matches.filter((m) => !data.countedIds.has(m.id)));
  const isToday = asked === today;
  const present = isToday && me?.status === "active" ? await getPresentOrNone() : null;
  const href = (d: string) => (d === today ? "/today" : `/today?d=${d}`);
  const Prev = locale === "he" ? ChevronRight : ChevronLeft;
  const Next = locale === "he" ? ChevronLeft : ChevronRight;
  const anyPending = data.summary.rows.some((r) => r.pending > 0);

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label={t.today.prevDay}>
          <Link href={href(addDays(asked, -1))}>
            <Prev className="size-5" />
          </Link>
        </Button>
        <div className="flex-1 text-center">
          <h1 className="text-xl font-bold">{isToday ? t.today.title : longDay(asked, locale)}</h1>
          {isToday ? (
            <p className="text-sm text-muted-foreground">{longDay(asked, locale)}</p>
          ) : (
            <Link href="/today" className="text-sm text-muted-foreground underline underline-offset-4">
              {t.today.backToToday}
            </Link>
          )}
        </div>
        {isToday ? (
          <span className="size-9" />
        ) : (
          <Button asChild variant="ghost" size="icon" aria-label={t.today.nextDay}>
            <Link href={href(addDays(asked, 1))}>
              <Next className="size-5" />
            </Link>
          </Button>
        )}
      </div>

      {me && present && <AtTheClub meId={me.id} initial={present} />}

      {data.matches.length === 0 ? (
        <div className="space-y-3 rounded-xl border bg-card p-6 text-center">
          <p className="text-muted-foreground">{isToday ? t.today.empty : t.today.emptyDay}</p>
          {isToday && (
            <Button asChild>
              <Link href="/log">{t.today.logFirst}</Link>
            </Button>
          )}
        </div>
      ) : (
        <>
          <DayAwards s={data.summary} byId={data.byId} t={t} locale={locale} />
          <section className="space-y-2">
            <DayTable s={data.summary} byId={data.byId} t={t} locale={locale} meId={me?.id} />
            {anyPending && <p className="text-xs text-muted-foreground">{t.today.pendingNote}</p>}
          </section>
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-muted-foreground">
              {t.today.matches} · {data.matches.length}
            </h2>
            <div className="divide-y rounded-xl border bg-card">
              {data.matches.map((m) => (
                <MatchRow
                  key={m.id}
                  m={m}
                  byId={data.byId}
                  delta={data.countedIds.has(m.id) ? data.result.deltas[m.id] : undefined}
                projected={projected[m.id]}
                  t={t}
                  locale={locale}
                />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
