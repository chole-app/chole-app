import { upcomingMondays } from "@/lib/club-night";
import { adminSetClubSetting } from "@/server/actions/admin";
import { requireAdminPage } from "@/server/auth";
import { readClubDetails } from "@/server/club-details";
import { readClubNight } from "@/server/club-night";
import { getT } from "@/server/i18n";
import { getClubRules } from "@/server/queries";
import { ClubDetailsForm } from "./club-details-form";
import { ClubNightForm } from "./club-night-form";
import { NumberSettingForm } from "./settings-form";

export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const [{ t }, rules, details, night] = await Promise.all([getT(), getClubRules(), readClubDetails(), readClubNight()]);
  const mondays = upcomingMondays(new Date(), night.lastSentOn).map((day) => ({ day, on: !night.skips.includes(day) }));
  const settings = [
    {
      key: "provisional_matches" as const,
      title: t.admin.provisionalMatches,
      hint: t.admin.provisionalMatchesHint,
      value: rules.provisionalMatches,
      min: 1,
      max: 20,
    },
    {
      key: "inactive_after_days" as const,
      title: t.admin.inactiveAfterDays,
      hint: t.admin.inactiveAfterDaysHint,
      value: rules.inactiveAfterDays,
      min: 7,
      max: 365,
    },
    {
      key: "confirm_hours_loser" as const,
      title: t.admin.confirmHoursLoser,
      hint: t.admin.confirmHoursLoserHint,
      value: rules.confirmHoursLoser,
      min: 1,
      max: 168,
    },
    {
      key: "confirm_hours_winner" as const,
      title: t.admin.confirmHoursWinner,
      hint: t.admin.confirmHoursWinnerHint,
      value: rules.confirmHoursWinner,
      min: 1,
      max: 168,
    },
    {
      key: "dispute_hours" as const,
      title: t.admin.disputeHours,
      hint: t.admin.disputeHoursHint,
      value: rules.disputeHours,
      min: 0,
      max: 168,
    },
  ];
  const fixedSettings = [
    {
      key: "starting_rating",
      title: t.admin.startingRating,
      hint: t.admin.startingRatingHint,
      value: rules.startingRating,
    },
    {
      key: "starting_rd",
      title: t.admin.startingRd,
      hint: t.admin.startingRdHint,
      value: rules.startingRd,
    },
    {
      key: "bo5_weight_pct",
      title: t.admin.bo5Weight,
      hint: t.admin.formatWeightHint(5),
      value: rules.bo5WeightPct,
    },
    {
      key: "bo7_weight_pct",
      title: t.admin.bo7Weight,
      hint: t.admin.formatWeightHint(7),
      value: rules.bo7WeightPct,
    },
  ];
  return (
    <div className="space-y-6 lg:max-w-2xl">
      <div className="divide-y rounded-xl border bg-card">
        {settings.map(({ title, hint, ...s }) => (
          <section key={s.key} className="space-y-1 px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <h2 className="text-sm font-medium">{title}</h2>
              <NumberSettingForm save={adminSetClubSetting.bind(null, s.key)} value={s.value} min={s.min} max={s.max} label={title} />
            </div>
            <p className="text-xs leading-snug text-muted-foreground">{hint}</p>
          </section>
        ))}
        {fixedSettings.map((s) => (
          <section key={s.key} className="space-y-1 px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <h2 className="text-sm font-medium">{s.title}</h2>
              <span className="shrink-0 text-sm font-medium tabular-nums text-muted-foreground">{s.value}</span>
            </div>
            <p className="text-xs leading-snug text-muted-foreground">{s.hint}</p>
          </section>
        ))}
      </div>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{t.admin.clubNight.title}</h2>
        <ClubNightForm enabled={night.enabled} startTime={night.startTime} days={mondays} />
      </section>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{t.admin.clubDetails.title}</h2>
        <ClubDetailsForm details={details} />
      </section>
    </div>
  );
}
