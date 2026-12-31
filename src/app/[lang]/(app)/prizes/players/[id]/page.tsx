import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppLink as Link } from "@/components/app-link";
import { BackButton } from "@/components/back-button";
import { monthName } from "@/components/competition";
import { PageLoader } from "@/components/ping-pong-loader";
import { PlayerAvatar } from "@/components/player-avatar";
import { PointsWeeks } from "@/components/points-weeks";
import { Button } from "@/components/ui/button";
import { clubToday, isIsoMonth, monthOf, nextMonth, prevMonth } from "@/lib/dates";
import { formatDay, nameIn } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { requireAdminPage } from "@/server/auth";
import { getMonthPoints, getPlayerBalance, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";

export const metadata: Metadata = { title: "Player points" };

type Props = PageProps<"/[lang]/prizes/players/[id]">;

// Admins only, opened from Admin → Prizes → Player points: a player's balance, prizes, and where the points came from. ?m=YYYY-MM.
export default function PlayerPointsPage(props: Props) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <PlayerPoints {...props} />
    </Suspense>
  );
}

async function PlayerPoints({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  await requireAdminPage(`/prizes/players/${id}`);
  const [{ t, locale }, config] = await Promise.all([getT(), readCompetitionConfig()]);
  const found = await getPlayerBalance(config, id);
  if (!found) notFound();
  const { player: p, balance, redemptions } = found;
  const c = t.competition;
  const a = c.admin.playerPoints;

  const current = monthOf(clubToday());
  const month = typeof sp.m === "string" && isIsoMonth(sp.m) && sp.m < current && sp.m >= config.first_month ? sp.m : current;
  const { scores, byId } = await getMonthPoints(month, config);
  const score = scores[p.id];
  const href = (m: string) => `/prizes/players/${p.id}${m === current ? "" : `?m=${m}`}`;

  return (
    <div className="space-y-5">
      <BackButton fallback="/admin/prizes/points" />
      <div className="flex items-center gap-3">
        <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={36} />
        <h1 className="min-w-0 truncate text-xl font-bold">{nameIn(p, locale)}</h1>
        {p.clubStaff && <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-xs">{c.store.status.staff}</span>}
      </div>

      {current < config.first_month && (
        <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm">{c.preview(monthName(t, config.first_month))}</p>
      )}

      <section className="flex flex-wrap items-end justify-between gap-4 rounded-2xl bg-primary p-4 text-primary-foreground">
        <div>
          <p className="text-sm opacity-75">{c.availablePoints}</p>
          <p className="text-4xl leading-none font-bold tabular-nums">{balance.available}</p>
        </div>
        <dl className="flex gap-5 text-sm">
          {(
            [
              [c.earnedPoints, balance.earned],
              [c.spentPoints, balance.spent],
              [a.onHold, balance.held],
            ] as const
          ).map(([label, n]) => (
            <div key={label}>
              <dt className="opacity-75">{label}</dt>
              <dd className="font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="space-y-2.5">
        <h2 className="font-semibold">{a.redeemed}</h2>
        {redemptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{a.redeemedNone}</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            {redemptions.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate font-medium">{locale === "he" ? x.prizeNameHe : x.prizeNameEn}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDay(t, clubToday(new Date(x.redeemedAt)))} · <span className="tabular-nums">{c.store.pointsCost(x.pointsCost)}</span>
                  </p>
                </div>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium",
                    x.status === "delivered" && "bg-win/15 text-win",
                    x.status === "pending" && "bg-accent/15",
                    x.status === "cancelled" && "bg-secondary text-muted-foreground",
                  )}
                >
                  {c.redemptions[x.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-center gap-2">
        {prevMonth(month) >= config.first_month ? (
          <Button asChild variant="ghost" size="icon" aria-label={c.prevMonth}>
            <Link href={href(prevMonth(month))}>
              <ChevronLeft className="size-5 rtl:rotate-180" />
            </Link>
          </Button>
        ) : (
          <span className="size-9" />
        )}
        <div className="min-w-0 flex-1 text-center">
          <h2 className="font-semibold">{a.how}</h2>
          <p className="text-sm text-muted-foreground">
            {monthName(t, month)}
            {score && <> · {c.pointsN(score.points)}</>}
          </p>
        </div>
        {month < current ? (
          <Button asChild variant="ghost" size="icon" aria-label={c.nextMonth}>
            <Link href={href(nextMonth(month))}>
              <ChevronRight className="size-5 rtl:rotate-180" />
            </Link>
          </Button>
        ) : (
          <span className="size-9" />
        )}
      </div>
      <PointsWeeks t={t} locale={locale} month={month} score={score} byId={byId} self={false} />
    </div>
  );
}
