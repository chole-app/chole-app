import "server-only";
import { addDays, daysBetween } from "@/lib/dates";
import { formatDay } from "@/lib/i18n";
import { INACTIVE_AFTER_DAYS } from "@/lib/rating/replay";
import { db } from "./db";
import { notify } from "./email";
import { getLadder } from "./queries";

/** How many days before dropping to the inactive list the warning goes out. */
export const WARN_DAYS_BEFORE = 7;

/** Days idle at which a player is warned: the last WARN_DAYS_BEFORE days they're still on the ladder. */
export const inWarningWindow = (idleDays: number, inactiveAfterDays = INACTIVE_AFTER_DAYS) =>
  idleDays >= inactiveAfterDays - WARN_DAYS_BEFORE && idleDays <= inactiveAfterDays;

/**
 * Daily (cron): warns players who are about to move to the inactive list. Each idle stretch is warned
 * about once: the claim on inactivity_warned_for is an atomic UPDATE, so overlapping runs can't double-send.
 */
export async function warnInactive(): Promise<number> {
  const { ladder, today, result } = await getLadder();
  const days = result.rules.inactiveAfterDays;
  const due = ladder.filter((e) => e.lastPlayed && inWarningWindow(daysBetween(e.lastPlayed, today), days));
  let sent = 0;
  for (const e of due) {
    const last = e.lastPlayed!;
    const { data } = await db()
      .from("players")
      .update({ inactivity_warned_for: last })
      .eq("id", e.id)
      .eq("status", "active")
      .not("auth_user_id", "is", null)
      .or(`inactivity_warned_for.is.null,inactivity_warned_for.neq.${last}`)
      .select("id");
    if (!data?.length) continue;
    const by = addDays(last, days);
    await notify([e.id], (t) => ({
      title: t.push.inactivity,
      body: t.push.inactivityBody(formatDay(t, last), formatDay(t, by)),
      url: "/log",
    }));
    sent++;
  }
  return sent;
}
