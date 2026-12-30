"use server";

import { refresh, updateTag } from "next/cache";
import { normalizePhone } from "@/lib/contact";
import { type ActionResult, ActionError, requireAdmin, requirePlayer, run } from "../auth";
import { type AvatarUploadUrls, commitAvatar, removePhotoFiles, signAvatarUploads, signOriginalPhoto } from "../avatar";
import { db } from "../db";

// Own-profile settings (PLAN.md §8, §11.4). Admins can change a photo too (actions/admin); only the player can remove it.

/** Players must have a phone (WhatsApp match updates); only admins can save a player without one. */
function requiredPhone(raw: string): string {
  if (!raw.trim()) throw new ActionError("phone_required");
  const phone = normalizePhone(raw);
  if (!phone) throw new ActionError("invalid_phone");
  return phone;
}

/** First login of an imported player with no phone on file (/hello asks for it). */
export async function saveMyPhone(raw: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    const { error } = await db().from("players").update({ phone: requiredPhone(raw) }).eq("id", me.id);
    if (error) throw new Error(error.message);
    refresh();
    return undefined;
  });
}

export async function updateMyProfile(input: {
  displayName: string;
  displayNameHe: string;
  phone: string;
}): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    const displayName = input.displayName.trim().replace(/\s+/g, " ");
    const displayNameHe = input.displayNameHe.trim().replace(/\s+/g, " ") || null;
    if (!displayName || displayName.length > 60 || (displayNameHe?.length ?? 0) > 60) throw new ActionError("name_required");
    const phone = requiredPhone(input.phone);
    const { error } = await db()
      .from("players")
      .update({ display_name: displayName, display_name_he: displayNameHe, phone })
      .eq("id", me.id);
    if (error) throw new Error(error.message);
    updateTag("ratings");
    return undefined;
  });
}

/** Step 2: signed upload URLs for the caller's own files only. */
export async function avatarUploadUrls(original: boolean): Promise<ActionResult<AvatarUploadUrls>> {
  return run(async () => signAvatarUploads((await requirePlayer()).id, original));
}

/** A short-lived link to the caller's own full photo, to change its crop; null if none was kept. */
export async function avatarOriginalUrl(): Promise<ActionResult<string | null>> {
  return run(async () => signOriginalPhoto(await requirePlayer()));
}

/** Step 3: point the profile at the uploaded file. */
export async function avatarCommit(): Promise<ActionResult> {
  return run(async () => {
    await commitAvatar(await requirePlayer());
    updateTag("ratings");
    return undefined;
  });
}

export async function avatarRemove(): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    if (me.avatarPath) await removePhotoFiles(me.avatarPath);
    const { error } = await db()
      .from("players")
      .update({ avatar_path: null, avatar_version: me.avatarVersion + 1 })
      .eq("id", me.id);
    if (error) throw new Error(error.message);
    updateTag("ratings");
    return undefined;
  });
}

export async function savePushSubscription(sub: { endpoint: string; p256dh: string; auth: string }): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    if (!/^https:\/\//.test(sub.endpoint) || !sub.p256dh || !sub.auth) throw new ActionError("not_allowed");
    const { error } = await db()
      .from("push_subscriptions")
      .upsert({ player_id: me.id, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth }, { onConflict: "endpoint" });
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export async function deletePushSubscription(endpoint: string): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    await db().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("player_id", me.id);
    return undefined;
  });
}

/** Admins only: the emails about sign-ups and first logins ("admin") or logged matches ("matches"). */
export async function setAdminEmails(kind: "admin" | "matches", on: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requireAdmin();
    const column = kind === "matches" ? "admin_match_emails" : "admin_alert_emails";
    const { error } = await db().from("players").update({ [column]: !!on }).eq("id", me.id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** Text size (Settings). The client applies it right away; this makes it follow the player to other devices. */
export async function setTextSize(size: number): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    if (size !== 0 && size !== 1 && size !== 2) throw new ActionError("not_allowed");
    const { error } = await db().from("players").update({ text_size: size }).eq("id", me.id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

export async function setEmailNotifications(on: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    const { error } = await db().from("players").update({ email_notifications: !!on }).eq("id", me.id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}

/** The Monday CholeX night reminder, push and email alike. */
export async function setClubNightReminders(on: boolean): Promise<ActionResult> {
  return run(async () => {
    const me = await requirePlayer();
    const { error } = await db().from("players").update({ club_night_reminders: !!on }).eq("id", me.id);
    if (error) throw new Error(error.message);
    return undefined;
  });
}
