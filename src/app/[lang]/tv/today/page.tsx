import type { Metadata } from "next";
import Image from "next/image";
import QRCode from "qrcode";
import { connection } from "next/server";
import { Suspense } from "react";
import { DayAwards, DayTable } from "@/components/day-board";
import { ActiveNowGate } from "@/components/active-now-gate";
import { MatchRow } from "@/components/match-row";
import { clubToday } from "@/lib/dates";
import { longDay } from "@/lib/i18n";
import { getT } from "@/server/i18n";
import { getDay, projectedDeltas } from "@/server/queries";
import { TvRuntime } from "../tv-client";

export const metadata: Metadata = { title: "Game night" };

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://chole.club";
const TABLE_ROWS = 12;

// Game night on the club TV: the whole day's table, awards and matches. Refreshes every 30 s.
export default async function TvTodayPage() {
  const qr = await QRCode.toString(`${SITE}/log`, { type: "svg", margin: 0, color: { dark: "#f3fbf6", light: "#00000000" } });
  const { t } = await getT();
  return (
    <div className="dark min-h-screen bg-background p-8 text-foreground">
      <TvRuntime />
      <Suspense fallback={null}>
        <ActiveNowGate />
      </Suspense>
      <header className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Image src="/cholex-logo-dark.png" alt="CholeX" width={285} height={40} unoptimized className="h-10 w-auto" />
          <span className="text-3xl font-bold text-accent">{t.today.tvTitle}</span>
          <Suspense>
            <DayLabel />
          </Suspense>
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

async function DayLabel() {
  await connection(); // "today" is read at request time, never prerendered
  const { locale } = await getT();
  return <span className="text-2xl text-muted-foreground">{longDay(clubToday(), locale)}</span>;
}

async function Board() {
  await connection();
  const [{ t, locale }, data] = await Promise.all([getT(), getDay(clubToday())]);
  // Not counted yet: what confirming each would do.
  const projected = projectedDeltas(data, data.matches.filter((m) => !data.countedIds.has(m.id)));
  if (data.matches.length === 0) {
    return (
      <div className="flex h-[700px] flex-col items-center justify-center gap-4 text-center">
        <p className="text-5xl font-bold">{t.today.tvEmpty}</p>
        <p className="text-2xl text-muted-foreground">{t.today.tvEmptyHint}</p>
      </div>
    );
  }
  const s = { ...data.summary, rows: data.summary.rows.slice(0, TABLE_ROWS) };
  const anyPending = data.summary.rows.some((r) => r.pending > 0);
  return (
    <div className="grid grid-cols-[3fr_2fr] gap-8">
      <div className="space-y-2">
        <DayTable s={s} byId={data.byId} t={t} locale={locale} tv />
        {anyPending && <p className="text-base text-muted-foreground">{t.today.pendingNote}</p>}
      </div>
      <div className="space-y-6">
        <DayAwards s={data.summary} byId={data.byId} t={t} locale={locale} tv />
        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-muted-foreground">
            {t.today.matches} · {data.matches.length}
          </h2>
          <div className="divide-y divide-border rounded-xl bg-card text-lg">
            {data.matches.slice(0, 7).map((m) => (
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
      </div>
    </div>
  );
}
