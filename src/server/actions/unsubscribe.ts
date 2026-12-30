"use server";

import { db } from "../db";
import { checkUnsubscribeToken, isUnsubscribeKind } from "../email";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Turns off notification emails (or the CholeX night reminder, or an admin's alert emails: the other kinds) for the player in a signed
 * unsubscribe link (no login needed).
 */
export async function unsubscribeEmail(playerId: string, token: string, kind?: string): Promise<{ ok: boolean }> {
  const k = isUnsubscribeKind(kind) ? kind : "notify";
  const column = { notify: "email_notifications", night: "club_night_reminders", admin: "admin_alert_emails", matches: "admin_match_emails" }[k];
  if (!UUID.test(playerId) || typeof token !== "string" || !checkUnsubscribeToken(playerId, token, k)) return { ok: false };
  const { error } = await db()
    .from("players")
    .update({ [column]: false })
    .eq("id", playerId);
  return { ok: !error };
}
