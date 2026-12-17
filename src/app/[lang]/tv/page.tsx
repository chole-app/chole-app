import type { Metadata } from "next";
import Image from "next/image";
import QRCode from "qrcode";
import { Suspense } from "react";
import { HighlightsStrip } from "@/components/highlights";
import { MatchRow } from "@/components/match-row";
import { Delta, Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { monthOf } from "@/lib/dates";
import { nameIn } from "@/lib/i18n";
import { isHotStreak, monthHighlights } from "@/lib/rating/awards";
import { compareMatches } from "@/lib/rating/replay";
import { getT } from "@/server/i18n";
import { getLadder, getPendingOn, replayPlayers, toRated } from "@/server/queries";
import { TvRuntime } from "./tv-client";

export const metadata: Metadata = { title: "TV" };

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://chole.club";

// Club TV (PLAN.md §11.7): dark, 1080p, ladder + latest matches + highlights + QR.
export default async function TvPage() {
  const qr = await QRCode.toString(`${SITE}/log`, { type: "svg", margin: 0, color: { dark: "#f3fbf6", light: "#00000000" } });
  const { t } = await getT();
  return (
    <div className="dark min-h-screen bg-background p-8 text-foreground">
      <TvRuntime />
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Image src="/logo.png" alt="CHOLE" width={240} height={42} unoptimized className="h-10 w-auto invert" />
          <span className="text-3xl font-bold text-accent">RANK</span>
        </div>
        <div className="flex items-center gap-4">
          <span className="max-w-48 text-end text-lg text-muted-foreground">{t.tv.scan}</span>
          <div className="size-28" dangerouslySetInnerHTML={{ __html: qr }} />
        </div>
      </header>
      <Suspense>
        <Board />
      </Suspense>
    </div>
  );
}

async function Board() {
  const [{ t, locale }, data] = await Promise.all([getT(), getLadder()]);
  const hl = monthHighlights(data.result, replayPlayers(data.players), monthOf(data.today), { excludeDeactivated: true });
  const ladder = data.ladder.filter((e) => e.section === "established" || e.section === "provisional").slice(0, 20);
  const latest = [...data.rated].sort((x, y) => compareMatches(toRated(y), toRated(x))).slice(0, 8);

  // Club night: on a day with matches, show today's (pending ones too) and the day's biggest gain.
  const ratedToday = data.rated.filter((m) => m.playedOn === data.today);
  const pendingToday = (await getPendingOn(data.today)).filter((m) => !ratedToday.some((r) => r.id === m.id));
  const today = [...ratedToday, ...pendingToday].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const gains = new Map<string, number>();
  for (const m of ratedToday) {
    const d = data.result.deltas[m.id];
    if (!d) continue;
    gains.set(m.a, (gains.get(m.a) ?? 0) + d.aAfter - d.aBefore);
    gains.set(m.b, (gains.get(m.b) ?? 0) + d.bAfter - d.bBefore);
  }
  const [topId, topGain] = [...gains].sort((x, y) => y[1] - x[1])[0] ?? [null, 0];
  const top = topId && Math.round(topGain) > 0 ? data.byId[topId] : null;
  return (
    <div className="grid grid-cols-[3fr_2fr] gap-8">
      <ol className="grid grid-flow-col grid-rows-10 gap-x-6 gap-y-2">
        {ladder.map((e) => {
          const p = data.byId[e.id];
          return (
            <li key={e.id} className="flex items-center gap-3 rounded-xl bg-card px-4 py-2">
              <span className="w-8 text-center text-2xl font-bold text-muted-foreground">
                <Num>{e.rank ?? "·"}</Num>
              </span>
              <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={44} />
              <span className="min-w-0 flex-1 truncate text-xl font-medium">
                {nameIn(p, locale)} {isHotStreak(e.streak) && "🔥"}
              </span>
              <span className="flex flex-col items-end leading-tight">
                <Num className={`text-2xl font-bold ${e.section === "provisional" ? "text-muted-foreground" : ""}`}>
                  {Math.round(e.rating)}
                </Num>
                <Delta value={e.lastDelta} className="text-sm" />
              </span>
            </li>
          );
        })}
      </ol>
      <div className="space-y-6">
        <HighlightsStrip hl={hl} byId={data.byId} t={t} locale={locale} hideEmpty dark />
        {top && (
          <div className="flex items-center gap-4 rounded-xl border border-accent/40 bg-accent/10 px-4 py-3">
            <PlayerAvatar id={top.id} name={nameIn(top, locale)} url={top.avatarUrl} size={56} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-accent">{t.tv.topGain}</p>
              <p className="truncate text-2xl font-bold">{nameIn(top, locale)}</p>
            </div>
            <Delta value={topGain} className="text-3xl font-bold" />
          </div>
        )}
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-muted-foreground">
            {today.length ? t.tv.today(today.length) : t.tv.latest}
          </h2>
          <div className="divide-y divide-border rounded-xl bg-card text-lg">
            {(today.length ? today.slice(0, top ? 7 : 8) : latest).map((m) => (
              <MatchRow key={m.id} m={m} byId={data.byId} delta={data.result.deltas[m.id]} t={t} locale={locale} />
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
