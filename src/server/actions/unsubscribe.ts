"use server";

import { db } from "../db";
import { checkUnsubscribeToken } from "../email";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Turns off notification emails for the player in a signed unsubscribe link (no login needed). */
export async function unsubscribeEmail(playerId: string, token: string): Promise<{ ok: boolean }> {
  if (!UUID.test(playerId) || typeof token !== "string" || !checkUnsubscribeToken(playerId, token)) return { ok: false };
  const { error } = await db().from("players").update({ email_notifications: false }).eq("id", playerId);
  return { ok: !error };
}
