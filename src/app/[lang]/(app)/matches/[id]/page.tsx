import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackButton } from "@/components/back-button";
import { Countdown } from "@/components/countdown";
import { formatDate, MatchDate, StatusBadge } from "@/components/match-row";
import { Delta, Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { MatchPointsCard } from "@/components/match-points-card";
import { RankMoved } from "@/components/rank-moved";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ping-pong-loader";
import { clubTime } from "@/lib/dates";
import { disputeDeadline } from "@/lib/dispute";
import { dictFor, isLocale, type Locale, nameIn } from "@/lib/i18n";
import { localizedPath, previewMetadata, SITE_URL } from "@/lib/site";
import { whatsappUrl } from "@/lib/whatsapp";
import { getMe } from "@/server/auth";
import { getMyMatchPoints } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getMatch, getOpenMatchesFor, getRatings, opponentPhone, projectedDeltas } from "@/server/queries";
import { AdminMatchActions, LateDispute, NextPendingMatch, PlayerMatchActions } from "./match-actions";

// The link preview (WhatsApp etc.) names the players and the score, in the link's language (/he/ or /en/).
// Preview bots get this in <head>: Next waits for generateMetadata for HTML-limited bots, WhatsApp included.
export async function generateMetadata({ params }: PageProps<"/[lang]/matches/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  const locale: Locale = isLocale(lang) ? lang : "he";
  const t = dictFor(locale);
  const [m, r] = await Promise.all([getMatch(id), getRatings()]);
  const A = m ? r.byId[m.a] : undefined;
  const B = m ? r.byId[m.b] : undefined;
  if (!m || !A || !B) return { title: t.matches.notFound };
  const a = nameIn(A, locale);
  const b = nameIn(B, locale);
  // The one who still has to confirm is the player who didn't log it.
  const confirmer = m.submittedBy === m.a ? b : m.submittedBy === m.b ? a : null;
  const counted = m.status === "confirmed" || (m.status === "pending" && Boolean(r.result.deltas[m.id]));
  const status =
    counted
      ? t.meta.matchConfirmed
      : m.status === "pending"
        ? confirmer
          ? t.meta.matchPending(confirmer)
          : t.matches.pending
        : t.matches[m.status];
  return previewMetadata(locale, {
    // Spaces around the colon keep each player's sets next to their name in Hebrew too.
    title: `${a} ${m.setsA} : ${m.setsB} ${b}`,
    description: `${status} · ${formatDate(m.playedOn, locale)} ${clubTime(m.createdAt)}`,
    path: `/matches/${m.id}`,
  });
}

export default function MatchPage({ params, searchParams }: PageProps<"/[lang]/matches/[id]">) {
  return (
    <Suspense fallback={<PageLoader className="h-80" />}>
      <MatchView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function MatchView({
  params,
  searchParams,
}: {
  params: PageProps<"/[lang]/matches/[id]">["params"];
  searchParams: PageProps<"/[lang]/matches/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const meP = getMe();
  const [{ t, locale }, m, r, me, open] = await Promise.all([
    getT(),
    getMatch(id),
    getRatings(),
    meP,
    meP.then((x) => (x && x.status === "active" ? getOpenMatchesFor(x.id) : [])),
  ]);
  if (!m) notFound();
  const A = r.byId[m.a];
  const B = r.byId[m.b];
  if (!A || !B) notFound();
  const delta = r.result.deltas[m.id];
  const counted = m.status === "confirmed" || (m.status === "pending" && Boolean(delta));
  const projected = counted ? undefined : projectedDeltas(r, [m])[m.id];
  const shown = counted ? delta : projected;
  const isPlayer = me && (me.id === m.a || me.id === m.b);
  const isAdmin = me?.role === "admin" && me.status === "active";
  const isSubmitter = me && me.id === m.submittedBy;
  // A match that counts can still be disputed by either player for the club's dispute hours.
  const disputeUntil =
    counted && isPlayer && me.status === "active" ? disputeDeadline(m, r.result.rules.disputeHours, r.now) : null;
  const submitter = m.submittedBy ? r.byId[m.submittedBy] : null;
  // The submitter is always player A (actions/match.ts), so the one to remind is B.
  const canRemind = m.status === "pending" && !counted && isSubmitter && me.status === "active" && m.a === me.id;
  const remindUrl = canRemind
    ? whatsappUrl(
        t.log.whatsappText(nameIn(B, locale), `${m.setsA}-${m.setsB}`, `${SITE_URL}${localizedPath(locale, `/matches/${m.id}`)}`),
        await opponentPhone(m.b),
      )
    : null;

  const side = (p: typeof A, sets: number, d: number | null, won: boolean) => (
    <Link href={`/players/${p.id}`} className="flex flex-1 flex-col items-center gap-2 text-center">
      <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={64} className={won ? "ring-2 ring-accent" : ""} />
      <span className={`text-sm ${won ? "font-semibold" : "text-muted-foreground"}`}>{nameIn(p, locale)}</span>
      <Num className={`text-4xl font-bold ${won ? "" : "text-muted-foreground"}`}>{sets}</Num>
      {d !== null && <Delta value={d} className={counted ? "text-sm" : "text-sm opacity-60"} />}
    </Link>
  );

  const awaitingOthers =
    me && me.status === "active"
      ? open.filter((o) => o.id !== m.id && o.status === "pending" && o.submittedBy !== me.id && !r.result.deltas[o.id])
      : [];
  const nextRaw = awaitingOthers[0];
  const nextAWon = nextRaw ? nextRaw.setsA > nextRaw.setsB : false;
  const nextW = nextRaw ? r.byId[nextAWon ? nextRaw.a : nextRaw.b] : undefined;
  const nextL = nextRaw ? r.byId[nextAWon ? nextRaw.b : nextRaw.a] : undefined;
  const nextPending =
    nextRaw && nextW && nextL
      ? {
          id: nextRaw.id,
          winnerName: nameIn(nextW, locale),
          loserName: nameIn(nextL, locale),
          setsWinner: Math.max(nextRaw.setsA, nextRaw.setsB),
          setsLoser: Math.min(nextRaw.setsA, nextRaw.setsB),
        }
      : null;

  const points = await getMyMatchPoints(me, m);
  const aWon = m.setsA > m.setsB;
  return (
    <div className="space-y-5">
      <BackButton fallback={isAdmin && !isPlayer ? "/admin" : "/matches"} />
      {/* Arrived from the Confirm button on a notification (public/sw.js). */}
      {sp.confirmed === "1" && counted && (
        <div className="flex items-center gap-3 rounded-xl border border-win/40 bg-win/10 p-4">
          <CircleCheck className="size-10 shrink-0 text-win" aria-hidden />
          <div>
            <p className="text-lg font-bold">{t.matches.confirmedTitle}</p>
            <p className="text-sm text-muted-foreground">{t.matches.confirmedBody}</p>
          </div>
        </div>
      )}
      {isPlayer && counted && (
        <Suspense fallback={null}>
          <RankMoved />
        </Suspense>
      )}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <MatchDate playedOn={m.playedOn} createdAt={m.createdAt} locale={locale} />
        <span className="flex items-center gap-2">
          {m.confirmSource === "import" && <Badge variant="outline">{t.matches.imported}</Badge>}
          <StatusBadge status={counted ? "confirmed" : m.status} t={t} />
        </span>
      </div>

      <div className="flex items-start gap-2 rounded-xl border bg-card p-4">
        {side(A, m.setsA, shown ? shown.aAfter - shown.aBefore : null, aWon)}
        <span className="pt-24 text-2xl text-muted-foreground">:</span>
        {side(B, m.setsB, shown ? shown.bAfter - shown.bBefore : null, !aWon)}
      </div>
      {!counted && projected && <p className="-mt-3 text-center text-xs text-muted-foreground">{t.matches.ifConfirmedHint}</p>}

      {points && <MatchPointsCard t={t} points={points} />}

      {m.games && m.games.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-medium">{t.matches.games}</p>
          <div className="flex flex-wrap gap-2">
            {m.games.map((g, i) => (
              <Num key={i} className="rounded-md border bg-card px-2 py-1 text-sm">
                {g.a}-{g.b}
              </Num>
            ))}
          </div>
        </div>
      )}

      {submitter && <p className="text-xs text-muted-foreground">{t.matches.loggedBy(nameIn(submitter, locale))}</p>}

      {m.status === "pending" && !counted && m.autoConfirmAt && <Countdown at={m.autoConfirmAt} />}

      {remindUrl && (
        <Button asChild className="h-12 w-full bg-[#25D366] text-base text-white hover:bg-[#1ebe5b]">
          <a href={remindUrl} target="_blank" rel="noreferrer">
            {t.matches.remindWhatsApp}
          </a>
        </Button>
      )}

      {m.status === "disputed" && (
        <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
          <p className="font-medium">{t.matches.waitingAdmin}</p>
          {(isPlayer || isAdmin) && m.disputeReason && (
            <p className="text-sm">
              <span className="text-muted-foreground">{t.matches.disputeReasonLabel}: </span>
              {m.disputeReason}
            </p>
          )}
        </div>
      )}
      {m.status === "cancelled" && (
        <p className="rounded-xl border bg-muted p-3 text-sm">
          {t.matches.cancelledBy(submitter ? nameIn(submitter, locale) : "—")}
        </p>
      )}
      {m.status === "voided" && <p className="rounded-xl border bg-muted p-3 text-sm">{t.matches.voidedByAdmin}</p>}

      {m.status === "pending" && !counted && !me && (
        <Button asChild className="h-12 w-full text-base">
          <Link href={`/login?next=${encodeURIComponent(`/matches/${m.id}`)}`}>{t.matches.loginToAct}</Link>
        </Button>
      )}
      {m.status === "pending" && !counted && isPlayer && me.status === "active" && (
        <PlayerMatchActions
          matchId={m.id}
          role={isSubmitter ? "submitter" : "opponent"}
          today={r.today}
          match={{ bestOf: m.bestOf, setsA: m.setsA, setsB: m.setsB, games: m.games, playedOn: m.playedOn }}
          me={{ id: A.id, name: nameIn(A, locale), avatarUrl: A.avatarUrl }}
          opponent={{ id: B.id, name: nameIn(B, locale), avatarUrl: B.avatarUrl }}
        />
      )}
      {disputeUntil && <LateDispute matchId={m.id} until={disputeUntil} />}
      {isPlayer && nextPending && (
        <NextPendingMatch
          next={nextPending}
          remaining={awaitingOthers.length}
          handled={!(m.status === "pending" && !counted && !isSubmitter)}
        />
      )}
      {isAdmin && (
        <AdminMatchActions
          matchId={m.id}
          status={m.status}
          own={!!isPlayer}
          hasMergedPlayer={Boolean(A.mergedInto || B.mergedInto)}
          today={r.today}
          match={{ bestOf: m.bestOf, setsA: m.setsA, setsB: m.setsB, games: m.games, playedOn: m.playedOn }}
          a={{ id: A.id, name: nameIn(A, locale), avatarUrl: A.avatarUrl }}
          b={{ id: B.id, name: nameIn(B, locale), avatarUrl: B.avatarUrl }}
        />
      )}
    </div>
  );
}
