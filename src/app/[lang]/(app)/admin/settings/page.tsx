import { adminSetClubSetting } from "@/server/actions/admin";
import { requireAdminPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getClubRules } from "@/server/queries";
import { NumberSettingForm } from "./settings-form";

export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const [{ t }, rules] = await Promise.all([getT(), getClubRules()]);
  const settings = [
    {
      key: "starting_rating" as const,
      title: t.admin.startingRating,
      hint: t.admin.startingRatingHint,
      value: rules.startingRating,
      min: 100,
      max: 3000,
    },
    {
      key: "starting_rd" as const,
      title: t.admin.startingRd,
      hint: t.admin.startingRdHint,
      value: rules.startingRd,
      min: 50,
      max: 350,
    },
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
      key: "bo5_weight_pct" as const,
      title: t.admin.bo5Weight,
      hint: t.admin.formatWeightHint(5),
      value: rules.bo5WeightPct,
      min: 100,
      max: 300,
    },
    {
      key: "bo7_weight_pct" as const,
      title: t.admin.bo7Weight,
      hint: t.admin.formatWeightHint(7),
      value: rules.bo7WeightPct,
      min: 100,
      max: 300,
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
  return (
    <div className="divide-y rounded-xl border bg-card lg:max-w-2xl">
      {settings.map(({ title, hint, ...s }) => (
        <section key={s.key} className="space-y-1 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <h2 className="text-sm font-medium">{title}</h2>
            <NumberSettingForm save={adminSetClubSetting.bind(null, s.key)} value={s.value} min={s.min} max={s.max} label={title} />
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{hint}</p>
        </section>
      ))}
    </div>
  );
}
