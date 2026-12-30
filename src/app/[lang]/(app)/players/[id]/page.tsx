import { Flame, PlusCircle, Rocket, Swords, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { formatDate, MatchRow } from "@/components/match-row";
import { NextMatchPoints } from "@/components/next-match-points";
import { Num } from "@/components/num";
import { FollowButton } from "@/components/follow-button";
import { PlayerAvatar } from "@/components/player-avatar";
import { WinLoss } from "@/components/score";
import { RatingChart } from "@/components/rating-chart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ping-pong-loader";
import { nameIn } from "@/lib/i18n";
import { isHotStreak, pastAwards } from "@/lib/rating/awards";
import { compareMatches, preview, withNow } from "@/lib/rating/replay";
import { WhatIf } from "@/components/what-if";
import { type Rival, rivals } from "@/lib/rating/rivals";
import { monthOf } from "@/lib/dates";
import { getMe } from "@/server/auth";
import { getNextMatchPoints } from "@/server/competition";
import { followedBy } from "@/server/followers";
import { getT } from "@/server/i18n";
import { getExternalResults, getRatings, replayPlayers, toRated } from "@/server/queries";
import { SettingsSheet } from "./settings-sheet";

export const metadata: Metadata = { title: "Player" };

const BADGE_ICONS = { mostImproved: TrendingUp, mostActive: Rocket, giantKiller: Swords };

export default function PlayerPage({ params }: PageProps<"/[lang]/players/[id]">) {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Profile params={params} />
    </Suspense>
  );
}

async function Profile({ params }: { params: PageProps<"/[lang]/players/[id]">["params"] }) {
  const { id } = await params;
  const [{ t, locale }, r, me, external] = await Promise.all([getT(), getRatings(), getMe(), getExternalResults(id)]);
  const p = r.byId[id];
  if (!p) notFound();
  if (p.mergedInto) redirect(`/players/${p.mergedInto}`);

  const s = r.result.players[id];
  const ladder = withNow(r.result, replayPlayers(r.players), r.today);
  const entry = ladder.find((e) => e.id === id);
  const isMe = me?.id === id;
  const following = me?.status === "active" ? await followedBy(me.id) : [];
  const canFollow = me?.status === "active" && !isMe && (p.status === "active" || following.includes(id));
  const name = nameIn(p, locale);
  const rawOther = locale === "he" ? (p.displayNameHe ? p.displayName : null) : p.displayNameHe;
  const otherName = rawOther && rawOther !== name ? rawOther : null;

  const games = s.gamesWon + s.gamesLost;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const mine = r.rated
    .filter((m) => m.a === id || m.b === id)
    .sort((x, y) => compareMatches(toRated(y), toRated(x)));
  const awards = pastAwards(r.result, replayPlayers(r.players), monthOf(r.today)).filter((a) => a.playerId === id);

  const points = s.history.map((h) => ({
    matchId: h.matchId,
    date: h.playedOn,
    rating: h.ratingAfter,
    won: h.won,
    opponent: nameIn(r.byId[h.opponentId], locale),
  }));

  // Head to head vs the viewer.
  const showH2h = me && !isMe && r.byId[me.id] && me.status === "active";
  const h2h = showH2h ? mine.filter((m) => m.a === me.id || m.b === me.id) : [];
  const h2hWins = h2h.filter((m) => (m.a === me?.id ? m.setsA > m.setsB : m.setsB > m.setsA)).length;
  const whatIf =
    showH2h && p.status === "active"
      ? { 3: preview(r.result, me.id, id, r.today, 3), 5: preview(r.result, me.id, id, r.today, 5), 7: preview(r.result, me.id, id, r.today, 7) }
      : null;
  // Same rule as the log page's opponent list: active, registered, not merged.
  const canLog = showH2h && p.status === "active" && p.registered;

  const nextMatch = canLog ? await getNextMatchPoints(me, id) : null;

  const rv = rivals(s);
  const rivalCards = (
    [
      ["nemesis", rv.nemesis],
      ["favorite", rv.favorite],
      ["mostPlayed", rv.mostPlayed],
    ] as const
  ).filter((x): x is readonly ["nemesis" | "favorite" | "mostPlayed", Rival] => x[1] !== null && !!r.byId[x[1].opponentId]);

  const stat = (label: string, value: React.ReactNode) => (
    <div className="rounded-xl border bg-card p-3 text-center">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <header className="flex items-center gap-4">
        <PlayerAvatar id={p.id} name={name} url={p.avatarUrl} size={80} priority enlarge />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className={`${canFollow ? "line-clamp-2 [overflow-wrap:anywhere]" : "truncate"} text-xl font-bold`}>{name}</h1>
          {otherName && <p className="truncate text-sm text-muted-foreground">{otherName}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Num className="text-2xl font-bold">{s.rated ? Math.round(entry?.rating ?? r.result.rules.startingRating) : "—"}</Num>
            {entry?.rank && <Badge variant="secondary">#{entry.rank}</Badge>}
            {entry?.section === "provisional" && <Badge variant="outline">{t.profile.provisional}</Badge>}
            {entry?.section === "inactive" && <Badge variant="outline">{t.profile.inactive}</Badge>}
            {p.status === "deactivated" && <Badge variant="outline">{t.admin.deactivated}</Badge>}
            {isHotStreak(s.streak) && (
              <Badge className="border-0 bg-accent/15 text-accent">
                <Flame className="size-3.5" aria-hidden />
                {t.badges.hotStreak(s.streak)}
              </Badge>
            )}
          </div>
        </div>
        {canFollow && <div className="self-start"><FollowButton playerId={id} name={name} following={following.includes(id)} /></div>}
      </header>

      {nextMatch?.opponents[0] && <NextMatchPoints t={t} next={nextMatch.opponents[0]} weekBonus={nextMatch.weekBonus} />}

      {isMe && (
        <SettingsSheet
          me={{ id: p.id, displayName: me.displayName, displayNameHe: me.displayNameHe, phone: me.phone, avatarUrl: p.avatarUrl, email: me.email, emailNotifications: me.emailNotifications, clubNightReminders: me.clubNightReminders, following: following.flatMap((f) => { const x = r.byId[f]; return x ? [{ id: x.id, displayName: x.displayName, displayNameHe: x.displayNameHe, avatarUrl: x.avatarUrl }] : []; }), textSize: me.textSize, admin: me.role === "admin" ? { alerts: me.adminAlertEmails, matches: me.adminMatchEmails } : null }}
        />
      )}

      {s.rated > 0 ? (
        <div className="grid grid-cols-3 gap-2">
          {stat(t.profile.peak, <Num>{s.peak !== null ? Math.round(s.peak) : "—"}</Num>)}
          {stat(t.profile.record, <WinLoss wins={s.wins} losses={s.losses} />)}
          {stat(t.profile.winRate, <Num>{pct(s.wins, s.rated)}</Num>)}
          {stat(t.profile.matches, <Num>{s.rated}</Num>)}
          {stat(t.profile.gameWinRate, <Num>{pct(s.gamesWon, games)}</Num>)}
          {stat(t.profile.streak, <Num>{s.streak > 0 ? `W${s.streak}` : s.streak < 0 ? `L${-s.streak}` : "—"}</Num>)}
        </div>
      ) : (
        <p className="text-muted-foreground">{t.profile.noMatches}</p>
      )}

      {showH2h && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {t.profile.h2h}: {t.profile.h2hVsYou} {name}
          </h2>
          <div className="rounded-xl border bg-card p-3 space-y-3">
            {h2h.length ? (
              <p className="text-center text-2xl font-bold">
                <WinLoss wins={h2hWins} losses={h2h.length - h2hWins} />
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t.profile.noH2h}</p>
            )}
            {whatIf && me && <WhatIf previews={whatIf} defaultFormat={me.lastBestOf} />}
          </div>
          {canLog && (
            <Button asChild className="h-12 w-full text-base">
              <Link href={`/log?opp=${p.id}`}>
                <PlusCircle className="size-5" aria-hidden />
                {t.profile.logVs(name)}
              </Link>
            </Button>
          )}
        </section>
      )}

      {points.length > 1 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.profile.history}</h2>
          <div className="rounded-xl border bg-card p-2">
            <RatingChart points={points} />
          </div>
        </section>
      )}

      {rivalCards.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.profile.rivals}</h2>
          <div className="grid grid-cols-3 gap-2">
            {rivalCards.map(([kind, x]) => {
              const o = r.byId[x.opponentId];
              return (
                <Link
                  key={kind}
                  href={`/players/${o.id}`}
                  className="flex flex-col items-center gap-1 rounded-xl border bg-card p-2 text-center"
                >
                  <span className="text-[0.6875rem] font-medium text-accent">{t.profile[kind]}</span>
                  <PlayerAvatar id={o.id} name={nameIn(o, locale)} url={o.avatarUrl} size={36} />
                  <span className="line-clamp-1 text-xs font-medium">{nameIn(o, locale)}</span>
                  <WinLoss wins={x.wins} losses={x.losses} className="text-[0.6875rem] text-muted-foreground" />
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {awards.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.profile.badges}</h2>
          <div className="flex flex-wrap gap-2">
            {awards.map((a) => {
              const Icon = BADGE_ICONS[a.kind];
              const [y, m] = a.month.split("-").map(Number);
              return (
                <Badge key={`${a.kind}-${a.month}`} variant="outline" className="gap-1 py-1">
                  <Icon className="size-3.5 text-accent" aria-hidden />
                  {t.badges[a.kind]} · {t.months[m - 1]} {y}
                </Badge>
              );
            })}
          </div>
        </section>
      )}

      {mine.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.profile.recentMatches}</h2>
          <div className="divide-y rounded-xl border bg-card">
            {mine.slice(0, 30).map((m) => (
              <MatchRow key={m.id} m={m} byId={r.byId} delta={r.result.deltas[m.id]} t={t} locale={locale} />
            ))}
          </div>
        </section>
      )}

      {external.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{t.profile.external}</h2>
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {external.map((x) => (
              <li key={x.id} className="flex items-center gap-2 px-3 py-2">
                <span className={`w-4 font-bold ${x.won ? "text-win" : "text-loss"}`}>{x.won ? "W" : "L"}</span>
                <span className="min-w-0 flex-1 truncate">{x.opponentName}</span>
                <Num className="text-muted-foreground">{`${x.setsFor}-${x.setsAgainst}`}</Num>
                <span className="w-16 text-end text-xs text-muted-foreground">{formatDate(x.playedOn, locale)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
