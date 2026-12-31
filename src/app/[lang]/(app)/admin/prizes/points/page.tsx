import { monthName } from "@/components/competition";
import { clubToday, monthOf } from "@/lib/dates";
import { requireAdminPage } from "@/server/auth";
import { getPlayerBalances, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";
import { PlayerPointsList } from "./points-client";

// How many points every player has. Tapping one shows how they got them.
export default async function AdminPlayerPointsPage() {
  await requireAdminPage("/admin/prizes/points");
  const [{ t }, config] = await Promise.all([getT(), readCompetitionConfig()]);
  const rows = (await getPlayerBalances(config)).map(({ player: p, balance }) => ({
    id: p.id,
    displayName: p.displayName,
    displayNameHe: p.displayNameHe,
    avatarUrl: p.avatarUrl,
    staff: p.clubStaff,
    ...balance,
  }));
  const a = t.competition.admin.playerPoints;
  const total = rows.reduce((sum, x) => (x.staff ? sum : sum + x.available), 0);
  return (
    <div className="space-y-4 lg:max-w-2xl">
      {monthOf(clubToday()) < config.first_month && (
        <p className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm">
          {t.competition.preview(monthName(t, config.first_month))}
        </p>
      )}
      <section className="rounded-2xl bg-primary p-4 text-primary-foreground">
        <p className="text-sm opacity-75">{a.total}</p>
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-4xl leading-tight font-bold tabular-nums">{total}</span>
          <span className="text-sm opacity-75">{a.worth(Math.round(total * config.ils_per_point))}</span>
        </p>
        <p className="mt-1.5 text-xs opacity-75">{a.noStaff}</p>
      </section>
      <PlayerPointsList rows={rows} />
      <p className="text-xs text-muted-foreground">{a.holdNote}</p>
    </div>
  );
}
