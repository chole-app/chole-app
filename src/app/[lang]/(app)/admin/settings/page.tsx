import { requireAdminPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { ClubSettingForm } from "./settings-form";

export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const [{ t }, r] = await Promise.all([getT(), getRatings()]);
  const settings = [
    {
      key: "provisional_matches" as const,
      title: t.admin.provisionalMatches,
      hint: t.admin.provisionalMatchesHint,
      value: r.result.rules.provisionalMatches,
      min: 1,
      max: 20,
    },
    {
      key: "inactive_after_days" as const,
      title: t.admin.inactiveAfterDays,
      hint: t.admin.inactiveAfterDaysHint,
      value: r.result.rules.inactiveAfterDays,
      min: 7,
      max: 365,
    },
  ];
  return (
    <div className="space-y-6 lg:max-w-md">
      {settings.map(({ title, hint, ...s }) => (
        <section key={s.key} className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
          <div className="space-y-3 rounded-xl border bg-card p-3">
            <p className="text-sm text-muted-foreground">{hint}</p>
            <ClubSettingForm settingKey={s.key} value={s.value} min={s.min} max={s.max} label={title} />
          </div>
        </section>
      ))}
    </div>
  );
}
