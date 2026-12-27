import type { Metadata } from "next";
import { AppLink as Link } from "@/components/app-link";
import { Suspense } from "react";
import { Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { WinLoss } from "@/components/score";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ping-pong-loader";
import { nameIn } from "@/lib/i18n";
import { safeNext } from "@/lib/next-param";
import { requirePlayerPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getLadder } from "@/server/queries";
import { PhotoStep } from "../welcome/photo-step";
import { PhoneForm } from "./phone-form";

export const metadata: Metadata = { title: "Welcome" };

// First login of an imported player (verifyCode sends them here once): the history that's already theirs.
export default function HelloPage({ searchParams }: PageProps<"/[lang]/hello">) {
  return (
    <Suspense fallback={<PageLoader className="h-96" />}>
      <Hello searchParams={searchParams} />
    </Suspense>
  );
}

async function Hello({ searchParams }: { searchParams: PageProps<"/[lang]/hello">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const me = await requirePlayerPage(`/hello?next=${encodeURIComponent(next)}`);
  const [{ t, locale }, { ladder, byId, result }] = await Promise.all([getT(), getLadder()]);
  const p = byId[me.id];
  const s = result.players[me.id];
  const entry = ladder.find((e) => e.id === me.id);
  const name = nameIn(me, locale);

  // Best win: the highest-rated opponent beaten (their rating at the time).
  let best: { opponentId: string; rating: number; playedOn: string } | null = null;
  for (const h of s?.history ?? []) {
    if (!h.won) continue;
    const opp = result.players[h.opponentId]?.history.find((x) => x.matchId === h.matchId);
    if (opp && (!best || opp.ratingBefore > best.rating)) best = { opponentId: h.opponentId, rating: opp.ratingBefore, playedOn: h.playedOn };
  }
  const first = s?.history[0]?.playedOn;
  const [fy, fm] = first ? first.split("-").map(Number) : [0, 0];
  const bestOpp = best ? byId[best.opponentId] : null;

  const stat = (label: string, value: React.ReactNode) => (
    <div className="rounded-xl border bg-card p-3 text-center">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-sm space-y-6 pt-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <PlayerAvatar id={me.id} name={name} url={p?.avatarUrl ?? null} size={88} priority />
        <h1 className="text-2xl font-bold">{t.hello.title(`\u2068${name}\u2069`) /* isolate: an English name inside Hebrew keeps the "!" at the end */}</h1>
        <p className="text-muted-foreground">{s && s.rated > 0 ? t.hello.hasHistory : t.hello.noHistory}</p>
      </div>

      {s && s.rated > 0 && entry && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {stat(t.profile.rating, <Num>{Math.round(entry.rating)}</Num>)}
            {stat(t.hello.rank, entry.rank ? <Num>#{entry.rank}</Num> : <span className="text-sm">{t.profile.provisional}</span>)}
            {stat(t.profile.record, <WinLoss wins={s.wins} losses={s.losses} />)}
          </div>
          <ul className="space-y-2 rounded-xl border bg-card p-3 text-sm">
            <li>{t.hello.matches(s.rated)}</li>
            {first && <li>{t.hello.since(`${t.months[fm - 1]} ${fy}`)}</li>}
            {best && bestOpp && (
              <li>
                {t.hello.bestWin(nameIn(bestOpp, locale))} <Num className="text-muted-foreground">({Math.round(best.rating)})</Num>
              </li>
            )}
            {entry.section === "inactive" && <li className="text-muted-foreground">{t.hello.inactive(result.rules.inactiveAfterDays)}</li>}
          </ul>
        </>
      )}

      {/* Imported players never see /welcome, so a missing phone is asked for here, and then an optional photo. */}
      {!me.phone ? (
        <PhoneForm />
      ) : (
        <PhotoStep needed={!me.avatarPath}>
          <div className="space-y-2">
            <Button asChild className="h-12 w-full text-base">
              <Link href={next === "/" ? `/players/${me.id}` : next}>{next === "/" ? t.hello.seeProfile : t.hello.continue}</Link>
            </Button>
            <Button asChild variant="outline" className="h-12 w-full text-base">
              <Link href="/log">{t.log.title}</Link>
            </Button>
          </div>
        </PhotoStep>
      )}
    </div>
  );
}
