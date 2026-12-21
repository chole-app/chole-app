import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { Suspense } from "react";
import { MatchRow } from "@/components/match-row";
import { RankMoved } from "@/components/rank-moved";
import { PageLoader } from "@/components/ping-pong-loader";
import { compareMatches } from "@/lib/rating/replay";
import { getMe } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getOpenMatchesFor, getRatings, toRated } from "@/server/queries";
import { Countdown } from "./[id]/match-actions";
import { PendingActions } from "./pending-actions";

export const metadata: Metadata = { title: "Matches" };

const FEED_SIZE = 60;

export default async function MatchesPage() {
  const { t } = await getT();
  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold">{t.matches.title}</h1>
        <Link href="/today" className="text-sm text-muted-foreground underline underline-offset-4">
          {t.today.title}
        </Link>
      </div>
      <Suspense fallback={null}>
        <RankMoved />
      </Suspense>
      <Suspense fallback={<PageLoader className="h-96" />}>
        <Feed />
      </Suspense>
    </div>
  );
}

async function Feed() {
  // My open matches load as soon as I'm known, alongside the ratings.
  const meP = getMe();
  const [{ t, locale }, r, me, open] = await Promise.all([
    getT(),
    getRatings(),
    meP,
    meP.then((m) => (m ? getOpenMatchesFor(m.id) : [])),
  ]);
  const counted = new Set(r.rated.map((m) => m.id));
  const action = open.filter((m) => m.status === "pending" && m.submittedBy !== me?.id && !counted.has(m.id));
  const waiting = open.filter((m) => (m.status === "pending" && m.submittedBy === me?.id && !counted.has(m.id)) || m.status === "disputed");
  const feed = [...r.rated].sort((x, y) => compareMatches(toRated(y), toRated(x))).slice(0, FEED_SIZE);

  const list = (items: typeof feed, withCountdown = false, showGames = false) => (
    <div className="divide-y rounded-xl border bg-card">
      {items.map((m) => (
        <MatchRow
          key={m.id}
          m={m}
          byId={r.byId}
          delta={r.result.deltas[m.id]}
          t={t}
          locale={locale}
          showGames={showGames}
          extra={
            withCountdown && m.status === "pending" && m.autoConfirmAt ? (
              <Countdown at={m.autoConfirmAt} className="text-xs" />
            ) : undefined
          }
        />
      ))}
    </div>
  );

  return (
    <>
      {action.length > 0 && (
        <PendingActions
          canAct={me?.status === "active"}
          items={action.map((m) => ({
            id: m.id,
            row: (
              <MatchRow
                m={m}
                byId={r.byId}
                t={t}
                locale={locale}
                showGames
                extra={m.autoConfirmAt ? <Countdown at={m.autoConfirmAt} className="text-xs" /> : undefined}
              />
            ),
          }))}
        />
      )}
      {waiting.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {t.matches.waiting} ({waiting.length})
          </h2>
          {list(waiting, true, true)}
        </section>
      )}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{t.matches.feed}</h2>
        {feed.length ? list(feed) : <p className="text-muted-foreground">{t.matches.noMatches}</p>}
      </section>
    </>
  );
}
