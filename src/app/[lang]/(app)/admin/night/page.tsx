import { upcomingMondays } from "@/lib/club-night";
import { requireAdminPage } from "@/server/auth";
import { readClubNight } from "@/server/club-night";
import { ClubNightForm } from "./club-night-form";

/** The Monday CholeX night reminder (PLAN.md §10). */
export default async function AdminClubNightPage() {
  await requireAdminPage("/admin/night");
  const night = await readClubNight();
  const days = upcomingMondays(new Date(), night.lastSentOn).map((day) => ({ day, on: !night.skips.includes(day) }));
  return (
    <div className="lg:max-w-2xl">
      <ClubNightForm enabled={night.enabled} startTime={night.startTime} days={days} />
    </div>
  );
}
