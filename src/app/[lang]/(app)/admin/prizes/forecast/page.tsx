import { COMPETITION_NUMBER_KEYS, type CompetitionRules } from "@/lib/competition";
import { nameIn } from "@/lib/i18n";
import { recentPlay } from "@/lib/prize-forecast";
import { requireAdminPage } from "@/server/auth";
import { getPrizes, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getRatings, toRated } from "@/server/queries";
import { Forecast } from "./forecast-client";

// How long it takes to earn each prize: with the live settings, and with other numbers an admin tries out.
export default async function AdminPrizeForecastPage() {
  await requireAdminPage("/admin/prizes/forecast");
  const [{ locale }, config, r, prizes] = await Promise.all([getT(), readCompetitionConfig(), getRatings(), getPrizes(false)]);
  const staff = new Set(config.excluded_players);
  const recent = recentPlay(r.today, r.rated.map(toRated), r.result);
  const names = Object.fromEntries(
    Object.keys(recent.ratings.players).flatMap((id) => {
      const p = r.byId[id];
      return p && p.status === "active" && !p.mergedInto && !staff.has(id) ? [[id, nameIn(p, locale)]] : [];
    }),
  );
  const rules = Object.fromEntries(COMPETITION_NUMBER_KEYS.map((k) => [k, config[k]])) as CompetitionRules;
  return (
    <Forecast
      // A saved change on the other page starts this one again from the new settings.
      key={JSON.stringify([rules, config.ils_per_point])}
      rules={rules}
      ilsPerPoint={config.ils_per_point}
      prizes={prizes
        .map((p) => ({ id: p.id, name: locale === "he" ? p.nameHe : p.nameEn, costIls: p.costIls }))
        .sort((x, y) => x.costIls - y.costIls)}
      recent={recent}
      names={names}
    />
  );
}
