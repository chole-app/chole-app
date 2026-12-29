import { ChevronLeft, ChevronRight, CircleCheck, Ticket, TrendingUp, Trophy } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { DRAW_PRIZE, DrawHeading, monthName, prizeText } from "@/components/competition";
import { Num } from "@/components/num";
import { PageLoader } from "@/components/ping-pong-loader";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { chanceOf, gapToBetterDraw, type Standing, weekOfMonth } from "@/lib/competition";
import { clubToday, daysBetween, isIsoMonth, monthEnd, monthOf, nextMonth, prevMonth } from "@/lib/dates";
import { type Dict, formatDay, type Locale, nameIn } from "@/lib/i18n";
import { type CompetitionDraw, type CompetitionMonth, competitionPage, getCompetitionMonth } from "@/server/competition";
import { getT } from "@/server/i18n";
import type { PublicPlayer } from "@/server/queries";

export const metadata: Metadata = { title: "Monthly competition" };

// The month's table, grouped by draw, with the reader's own place on top. ?m=YYYY-MM for earlier months.
export default function CompetitionPage({ searchParams }: PageProps<"/[lang]/competition">) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Competition searchParams={searchParams} />
    </Suspense>
  );
}

async function Competition({ searchParams }: { searchParams: PageProps<"/[lang]/competition">["searchParams"] }) {
  const [{ t, locale }, { me, admin, config }, sp] = await Promise.all([getT(), competitionPage(), searchParams]);
  const c = t.competition;
  const current = monthOf(clubToday());

  if (!admin && current < config.first_month) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold">{c.title}</h1>
        <div className="space-y-3 rounded-xl border bg-card p-6 text-center">
          <Trophy className="mx-auto size-8 text-accent" aria-hidden />
          <p className="font-medium">{c.startsIn(monthName(t, config.first_month))}</p>
          <Button asChild>
            <Link href="/competition/rules">{c.howItWorks}</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Admins can also look at months before the start, to see how the rules would have worked.
  const asked = typeof sp.m === "string" && isIsoMonth(sp.m) && sp.m < current ? sp.m : current;
  const month = !admin && asked < config.first_month ? current : asked;
  const data = await getCompetitionMonth(month, config);
  const { table, rules, draw, byId, today } = data;
  const isCurrent = month === current;
  const mine = me ? table.find((s) => s.playerId === me.id) : undefined;
  const staff = !!me && !draw && config.excluded_players.includes(me.id);
  const last = data.draws.findLast((d) => d.month < month);
  const href = (m: string) => (m === current ? "/competition" : `/competition?m=${m}`);
  const Prev = locale === "he" ? ChevronRight : ChevronLeft;
  const Next = locale === "he" ? ChevronLeft : ChevronRight;
  const canGoBack = admin || prevMonth(month) >= config.first_month;

  return (
    <div className="space-y-5">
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
        <div className="flex-1 text-center">
          <h1 className="text-xl font-bold">{c.title}</h1>
          <p className="text-sm text-muted-foreground">
            {monthName(t, month)}
            {isCurrent && <> · {c.daysLeft(daysBetween(today, monthEnd(month)))}</>}
          </p>
        </div>
        {isCurrent ? (
          <span className="size-9" />
        ) : (
          <Button asChild variant="ghost" size="icon" aria-label={c.nextMonth}>
            <Link href={href(nextMonth(month))}>
              <Next className="size-5" />
            </Link>
          </Button>
        )}
      </div>

      {month < config.first_month && (
        <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm">
          {c.preview(monthName(t, config.first_month))}
        </p>
      )}

      {draw && <Results draw={draw} byId={byId} t={t} locale={locale} />}
      {!draw && !isCurrent && month >= config.first_month && (
        <p className="rounded-xl border bg-card px-3 py-2.5 text-sm text-muted-foreground">{c.waitingDraw}</p>
      )}

      {mine ? (
        <Mine s={mine} data={data} today={today} live={isCurrent} t={t} />
      ) : (
        me && isCurrent && <p className="rounded-xl border bg-card px-3 py-2.5 text-sm">{staff ? c.youAreStaff : c.notPlayed}</p>
      )}

      <div className="flex gap-2">
        {mine && (
          <Button asChild className="flex-1">
            <Link href={`/competition/points?m=${month}`}>{c.myPoints}</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="flex-1">
          <Link href="/competition/rules">{c.howItWorks}</Link>
        </Button>
      </div>

      {isCurrent && last && (
        <Link
          href={href(last.month)}
          className="flex items-center justify-between rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-medium"
        >
          {c.resultsOf(monthName(t, last.month))}
          <span aria-hidden className="text-accent rtl:rotate-180">→</span>
        </Link>
      )}

      {table.length === 0 && <p className="text-muted-foreground">{c.empty}</p>}
      {([1, 2, 3] as const).map((n) => {
        const rows = table.filter((s) => s.draw === n);
        if (rows.length === 0) return null;
        return (
          <section key={n} className="space-y-2">
            <DrawHeading draw={n} rules={rules} t={t} />
            <Rows rows={rows} month={month} byId={byId} meId={me?.id} t={t} locale={locale} />
          </section>
        );
      })}
      {table.some((s) => s.draw === null) && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{c.notInDraw}</h2>
          <Rows rows={table.filter((s) => s.draw === null)} month={month} byId={byId} meId={me?.id} t={t} locale={locale} />
        </section>
      )}
      <p className="text-sm text-muted-foreground">{c.staff}</p>
    </div>
  );
}

/** The reader's place, points, draw and chance. */
function Mine({ s, data, today, live, t }: { s: Standing; data: CompetitionMonth; today: string; live: boolean; t: Dict }) {
  const c = t.competition;
  const { table, rules } = data;
  const gap = live ? gapToBetterDraw(table, s) : null;
  const counted = s.weeks.find((w) => w.week === weekOfMonth(today))?.counted ?? 0;
  const line = "flex items-center gap-2 text-sm [&_svg]:size-4.5 [&_svg]:shrink-0 [&_svg]:text-accent";
  return (
    <section className="space-y-3 rounded-2xl bg-primary p-4 text-primary-foreground">
      <dl className="flex gap-7">
        {[
          [c.place, s.place],
          [c.points, s.points],
        ].map(([label, n]) => (
          <div key={label}>
            <dt className="text-sm opacity-75">{label}</dt>
            <dd className="text-4xl leading-none font-bold tabular-nums">{n}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-1.5 border-t border-primary-foreground/15 pt-3">
        {s.draw ? (
          <>
            <p className={line}>
              <Trophy aria-hidden />
              {c.draw(s.draw)}: {prizeText(t, DRAW_PRIZE[s.draw], rules)}
            </p>
            {!data.draw && (
              <p className={line}>
                <Ticket aria-hidden />
                <span>
                  {c.chance} <Num>{Math.round(chanceOf(table, s) * 100)}%</Num>
                </span>
              </p>
            )}
          </>
        ) : (
          <p className={line}>
            <Trophy aria-hidden />
            {c.notInDraw}
          </p>
        )}
        {gap && (
          <p className={line}>
            <TrendingUp aria-hidden />
            {c.gap(gap.points, gap.place)}
          </p>
        )}
        {live && (
          <p className={line}>
            <CircleCheck aria-hidden />
            {c.leftThisWeek(Math.max(0, rules.weekly_limit - counted))}
          </p>
        )}
      </div>
    </section>
  );
}

function Results({ draw, byId, t, locale }: { draw: CompetitionDraw; byId: Record<string, PublicPlayer>; t: Dict; locale: Locale }) {
  const c = t.competition;
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{c.results}</h2>
        <span className="text-xs text-muted-foreground">{c.drawnOn(formatDay(t, clubToday(new Date(draw.drawnAt))))}</span>
      </div>
      {draw.winners.map((w) => {
        const p = byId[w.playerId];
        if (!p) return null;
        return (
          <div key={w.draw} className="space-y-3 rounded-xl border bg-card p-3.5">
            <DrawHeading draw={w.draw} rules={draw.rules} t={t} as="span" />
            <Link href={`/players/${p.id}`} className="flex items-center gap-3">
              <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={48} />
              <span className="min-w-0">
                <span className="block truncate text-lg leading-tight font-semibold">{nameIn(p, locale)}</span>
                <span className="text-sm text-muted-foreground">
                  {c.placeN(w.place)} · {c.pointsN(w.points)}
                </span>
              </span>
            </Link>
            {w.prize !== DRAW_PRIZE[w.draw] && (
              <p className="rounded-lg bg-secondary px-2.5 py-1.5 text-sm">{c.changedPrize(prizeText(t, w.prize, draw.rules))}</p>
            )}
          </div>
        );
      })}
    </section>
  );
}

function Rows({
  rows,
  month,
  byId,
  meId,
  t,
  locale,
}: {
  rows: Standing[];
  month: string;
  byId: Record<string, PublicPlayer>;
  meId?: string;
  t: Dict;
  locale: Locale;
}) {
  return (
    <ol className="divide-y overflow-hidden rounded-xl border bg-card">
      {rows.map((s) => {
        const p = byId[s.playerId];
        if (!p) return null;
        return (
          <li key={s.place}>
            <Link
              href={`/competition/points?m=${month}&p=${p.id}`}
              className={`flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50 ${p.id === meId ? "bg-accent/10" : ""}`}
            >
              <span className="w-6 text-center text-sm font-semibold text-muted-foreground tabular-nums">{s.place}</span>
              <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={36} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{nameIn(p, locale)}</span>
                {s.resting && <span className="block text-xs text-muted-foreground">{t.competition.won}</span>}
              </span>
              <span className="font-semibold tabular-nums">{s.points}</span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
