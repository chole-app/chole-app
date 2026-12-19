import { requireAdminPage } from "@/server/auth";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { ProvisionalMatchesForm } from "./settings-form";

export default async function AdminSettingsPage() {
  await requireAdminPage("/admin/settings");
  const [{ t }, r] = await Promise.all([getT(), getRatings()]);
  return (
    <section className="space-y-2 lg:max-w-md">
      <h2 className="text-sm font-semibold text-muted-foreground">{t.admin.provisionalMatches}</h2>
      <div className="space-y-3 rounded-xl border bg-card p-3">
        <p className="text-sm text-muted-foreground">{t.admin.provisionalMatchesHint}</p>
        <ProvisionalMatchesForm value={r.result.provisionalMatches} />
      </div>
    </section>
  );
}
