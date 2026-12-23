import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ping-pong-loader";
import { formatWeight, glickoAsOf } from "@/lib/rating/replay";
import { requirePlayerPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { PhoneForm } from "../hello/phone-form";
import { LogMatch, type Opponent } from "./log-match";

export const metadata: Metadata = { title: "Log" };

export default async function LogPage() {
  const { t } = await getT();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">{t.log.title}</h1>
      <Suspense fallback={<PageLoader className="h-96" />}>
        <Logger />
      </Suspense>
    </div>
  );
}

async function Logger() {
  // The ratings are public: read them while the login is checked.
  const [me, r] = await Promise.all([requirePlayerPage("/log"), getRatings()]);
  // Saving the phone refreshes this page, which then shows the logger. logMatch checks it too.
  if (!me.phone) return <PhoneForm reason="log" />;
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
      weights={{ 3: 1, 5: formatWeight(5, r.result.rules), 7: formatWeight(7, r.result.rules) }}
      today={r.today}
    />
  );
}
