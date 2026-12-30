import "server-only";
import { reminderDay, secondsUntilStart } from "@/lib/club-night";
import { db } from "./db";
import { notify } from "./email";

/** Login codes share Resend's 100 emails a day: the reminder never uses more than this. */
const MAX_EMAILS = 60;

export interface ClubNight {
  enabled: boolean;
  startTime: string;
  lastSentOn: string | null;
  /** Mondays with no CholeX night, 'YYYY-MM-DD'. */
  skips: string[];
}

export async function readClubNight(): Promise<ClubNight> {
  const [n, s] = await Promise.all([
    db().from("club_night").select("enabled, start_time, last_sent_on").single(),
    db().from("club_night_skips").select("day"),
  ]);
  if (n.error) throw new Error(`club_night: ${n.error.message}`);
  if (s.error) throw new Error(`club_night_skips: ${s.error.message}`);
  return { enabled: n.data.enabled, startTime: n.data.start_time, lastSentOn: n.data.last_sent_on, skips: s.data.map((r) => r.day) };
}

/** Active players who have logged in and haven't turned the reminder off. */
export async function reminderAudience(): Promise<string[]> {
  const { data, error } = await db()
    .from("players")
    .select("id")
    .eq("status", "active")
    .is("merged_into", null)
    .not("auth_user_id", "is", null)
    .eq("club_night_reminders", true);
  if (error) throw new Error(`club night audience: ${error.message}`);
  return data.map((p) => p.id);
}

/** Atomic: true for one caller per day, however many runs overlap. */
export async function claimReminder(day: string): Promise<boolean> {
  const { data, error } = await db()
    .from("club_night")
    .update({ last_sent_on: day })
    .eq("id", true)
    .eq("enabled", true)
    .or(`last_sent_on.is.null,last_sent_on.lt.${day}`)
    .select("id");
  if (error) throw new Error(`club night claim: ${error.message}`);
  return data.length > 0;
}

/** Monday cron: the "CholeX night tonight" reminder. Returns why nothing was sent, or to how many players. */
export async function sendClubNightReminder(now = new Date()): Promise<{ sent: number } | { skipped: string }> {
  const day = reminderDay(now);
  if (!day) return { skipped: "not the time" };
  const night = await readClubNight();
  if (!night.enabled) return { skipped: "turned off" };
  if (night.skips.includes(day)) return { skipped: "no CholeX night" };
  // Everything that can fail comes before the claim, so a later run can still send.
  const ids = await reminderAudience();
  if (!(await claimReminder(day))) return { skipped: "already sent" };
  await notify(
    ids,
    (t) => ({ title: t.push.clubNight, body: t.push.clubNightBody(night.startTime), url: "/today" }),
    { kind: "night", ttl: secondsUntilStart(now, night.startTime), maxEmails: MAX_EMAILS },
  );
  return { sent: ids.length };
}
