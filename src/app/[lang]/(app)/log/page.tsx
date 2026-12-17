import type { Metadata } from "next";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { glickoAsOf } from "@/lib/rating/replay";
import { requirePlayerPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { LogMatch, type Opponent } from "./log-match";

export const metadata: Metadata = { title: "Log" };

export default async function LogPage() {
  const { t } = await getT();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t.log.title}</h1>
      <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
        <Logger />
      </Suspense>
    </div>
  );
}

async function Logger() {
  const me = await requirePlayerPage("/log");
  const r = await getRatings();
  const g = (id: string) => {
    const s = r.result.players[id];
    const x = glickoAsOf(s, r.today);
    return { mu: x.mu, phi: x.phi, sigma: x.sigma };
  };
  const opponents: Opponent[] = r.players
    .filter((p) => p.id !== me.id && p.registered && p.status === "active" && !p.mergedInto)
    .map((p) => ({
      id: p.id,
      displayName: p.displayName,
      displayNameHe: p.displayNameHe,
      avatarUrl: p.avatarUrl,
      g: g(p.id),
    }));
  // Recent opponents: most recent first, from my rated history.
  const recent: string[] = [];
  for (const h of [...(r.result.players[me.id]?.history ?? [])].reverse()) {
    if (!recent.includes(h.opponentId) && opponents.some((o) => o.id === h.opponentId)) recent.push(h.opponentId);
    if (recent.length >= 6) break;
  }
  const mine = r.byId[me.id];
  return (
    <LogMatch
      me={{ id: me.id, displayName: me.displayName, displayNameHe: me.displayNameHe, avatarUrl: mine?.avatarUrl ?? null, g: g(me.id) }}
      opponents={opponents}
      recent={recent}
      defaultBestOf={me.lastBestOf}
      today={r.today}
    />
  );
}
