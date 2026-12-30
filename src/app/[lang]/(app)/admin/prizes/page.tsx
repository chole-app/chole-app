import { clubToday, monthOf } from "@/lib/dates";
import { formatDay, nameIn } from "@/lib/i18n";
import { requireAdminPage } from "@/server/auth";
import { getPrizes, getRedemptions, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { type AdminRedemptionRow, PrizeCatalog, RedemptionsList } from "./prizes-client";

// The day-to-day work: redemptions to hand over (first, because the message about one opens this page) and the prizes.
export default async function AdminPrizesPage() {
  await requireAdminPage("/admin/prizes");
  const currentMonth = monthOf(clubToday());
  const [{ t, locale }, config, r, prizes] = await Promise.all([getT(), readCompetitionConfig(), getRatings(), getPrizes(false)]);
  const redemptions = await getRedemptions(r.byId);
  const a = t.competition.admin;
  const name = (id: string) => (r.byId[id] ? nameIn(r.byId[id], locale) : "?");
  const monthActive = redemptions.filter((x) => x.month === currentMonth && x.status !== "cancelled");
  const monthlyUsed: Record<string, number> = {};
  for (const x of monthActive) monthlyUsed[x.prizeId] = (monthlyUsed[x.prizeId] ?? 0) + 1;

  const sortedRedemptions: AdminRedemptionRow[] = [
    ...redemptions.filter((x) => x.status === "pending"),
    ...redemptions.filter((x) => x.status !== "pending").slice(0, 30),
  ].map((x) => ({
    id: x.id,
    playerName: name(x.playerId),
    prizeName: locale === "he" ? x.prizeNameHe : x.prizeNameEn,
    pointsCost: x.pointsCost,
    costIls: x.costIls,
    status: x.status,
    dateLabel: formatDay(t, clubToday(new Date(x.redeemedAt))),
  }));

  const heading = "text-sm font-semibold text-muted-foreground";
  return (
    <div className="space-y-6 lg:max-w-2xl">
      <section className="space-y-2">
        <h2 className={heading}>{a.redemptionsHeading}</h2>
        <div className="overflow-hidden rounded-xl border bg-card">
          <RedemptionsList rows={sortedRedemptions} />
        </div>
      </section>

      <section className="space-y-2">
        <PrizeCatalog prizes={prizes} currentMonth={currentMonth} monthlyUsed={monthlyUsed} ilsPerPoint={config.ils_per_point} />
      </section>
    </div>
  );
}
