import { requireAdminPage } from "@/server/auth";
import { adminPlayers } from "@/server/admin-queries";
import { getLadder } from "@/server/queries";
import { type PlayerActivity, PlayersAdmin } from "../admin-client";

export default async function AdminPlayersPage() {
  const me = await requireAdminPage("/admin/players");
  const [players, { ladder, result }] = await Promise.all([adminPlayers(), getLadder()]);
  // Same rule as the ladder: active = played in the last inactiveAfterDays (club setting); inactive = idle longer, or never played.
  // Deactivated accounts aren't on the ladder and appear only under All.
  const activity: Record<string, PlayerActivity> = {};
  for (const e of ladder) {
    activity[e.id] = {
      active: e.section === "established" || e.section === "provisional",
      lastPlayed: e.lastPlayed,
    };
  }
  return <PlayersAdmin players={players} activity={activity} meId={me.id} inactiveAfterDays={result.rules.inactiveAfterDays} />;
}
