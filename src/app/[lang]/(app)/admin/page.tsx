import { MatchRow } from "@/components/match-row";
import { Badge } from "@/components/ui/badge";
import { requireAdminPage } from "@/server/auth";
import { adminQueues, recentAllMatches } from "@/server/admin-queries";
import { getT } from "@/server/i18n";
import { getRatings, projectedDeltas } from "@/server/queries";
import { EnterMatch } from "./admin-client";
import { AdminMatchesTable, QuickActions, type TablePlayer } from "./admin-matches";

export default async function AdminMatchesPage() {
  const me = await requireAdminPage("/admin");
  const [{ t, locale }, r, q, all] = await Promise.all([getT(), getRatings(), adminQueues(), recentAllMatches(500)]);
  const registered = r.players.filter((p) => p.registered && p.status === "active" && !p.mergedInto);
  const projected = projectedDeltas(r, [...q.disputed, ...q.pending]);
  const own = (m: { a: string; b: string }) => m.a === me.id || m.b === me.id;
  const ownBadge = <Badge variant="outline">{t.admin.ownMatch}</Badge>;

  // For the desktop table: only what it shows.
  const players: Record<string, TablePlayer> = {};
  for (const p of r.players) {
    players[p.id] = {
      id: p.id,
      displayName: p.displayName,
      displayNameHe: p.displayNameHe,
      avatarUrl: p.avatarUrl,
      mergedInto: p.mergedInto,
    };
  }
  const deltas: Record<string, [number, number]> = {};
  for (const m of all) {
    const d = r.result.deltas[m.id];
    if (d) deltas[m.id] = [d.aAfter - d.aBefore, d.bAfter - d.bBefore];
  }

  return (
    <div className="space-y-6">
      <EnterMatch players={registered} today={r.today} />

      {/* What needs action. Desktop: disputes and pending side by side; each row can be settled in place. */}
      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:space-y-0">
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-destructive">
            {t.admin.disputes} {q.disputed.length > 0 && `(${q.disputed.length})`}
          </h2>
          {q.disputed.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.admin.noDisputes}</p>
          ) : (
            <div className="divide-y rounded-xl border bg-card">
              {q.disputed.map((m) => (
                <div key={m.id}>
                  <MatchRow m={m} byId={r.byId} projected={projected[m.id]} t={t} locale={locale} extra={own(m) ? ownBadge : undefined} />
                  {m.disputeReason && <p className="px-3 pb-2 text-xs text-muted-foreground">“{m.disputeReason}”</p>}
                  <QuickActions
                    id={m.id}
                    status={m.status}
                    hasMergedPlayer={Boolean(r.byId[m.a]?.mergedInto || r.byId[m.b]?.mergedInto)}
                    className="px-3 pb-3"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {t.admin.pendingQueue} {q.pending.length > 0 && `(${q.pending.length})`}
          </h2>
          {q.pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.admin.noPending}</p>
          ) : (
            <div className="divide-y rounded-xl border bg-card">
              {q.pending.map((m) => (
                <div key={m.id}>
                  <MatchRow m={m} byId={r.byId} projected={projected[m.id]} t={t} locale={locale} extra={own(m) ? ownBadge : undefined} />
                  <QuickActions
                    id={m.id}
                    status={m.status}
                    hasMergedPlayer={Boolean(r.byId[m.a]?.mergedInto || r.byId[m.b]?.mergedInto)}
                    className="px-3 pb-3"
                  />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{t.admin.allMatches}</h2>
        {/* Phone: the compact list. Desktop: a searchable table. */}
        <div className="divide-y rounded-xl border bg-card lg:hidden">
          {all.slice(0, 60).map((m) => (
            <MatchRow key={m.id} m={m} byId={r.byId} delta={r.result.deltas[m.id]} t={t} locale={locale} />
          ))}
        </div>
        <div className="hidden lg:block">
          <AdminMatchesTable matches={all} players={players} deltas={deltas} />
        </div>
      </section>
    </div>
  );
}
