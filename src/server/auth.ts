import "server-only";
import { asTextSize, type TextSize } from "@/lib/text-size";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { normalizeEmail } from "@/lib/contact";
import { safeNext } from "@/lib/next-param";
import { db } from "./db";
import { authClient } from "./supabase-auth";

// The whole security boundary (PLAN.md §7): db() bypasses RLS, so every protected read/write goes
// through these helpers. Identity comes from getClaims() (verified JWT), never getSession().

export interface AuthUser {
  id: string;
  email: string;
}

export interface Me {
  id: string;
  authUserId: string;
  displayName: string;
  displayNameHe: string | null;
  email: string | null;
  phone: string | null;
  role: "player" | "admin";
  status: "active" | "deactivated";
  avatarPath: string | null;
  avatarVersion: number;
  lastBestOf: 3 | 5 | 7;
  preferredLang: "he" | "en";
  emailNotifications: boolean;
  clubNightReminders: boolean;
  adminAlertEmails: boolean;
  adminMatchEmails: boolean;
  textSize: TextSize;
}

export class ActionError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export const getAuthUser = cache(async (): Promise<AuthUser | null> => {
  // Session checks compare token expiry with the clock: always request-time, never prerendered.
  await connection();
  const supabase = await authClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const email = typeof data.claims.email === "string" ? normalizeEmail(data.claims.email) : "";
  return { id: data.claims.sub, email };
});

/* eslint-disable @typescript-eslint/no-explicit-any */
const toMe = (r: any): Me => ({
  id: r.id,
  authUserId: r.auth_user_id,
  displayName: r.display_name,
  displayNameHe: r.display_name_he,
  email: r.email,
  phone: r.phone,
  role: r.role,
  status: r.status,
  avatarPath: r.avatar_path,
  avatarVersion: r.avatar_version,
  lastBestOf: r.last_best_of,
  preferredLang: r.preferred_lang,
  emailNotifications: r.email_notifications ?? true,
  clubNightReminders: r.club_night_reminders ?? true,
  adminAlertEmails: r.admin_alert_emails ?? true,
  adminMatchEmails: r.admin_match_emails ?? true,
  textSize: asTextSize(r.text_size),
});
/* eslint-enable @typescript-eslint/no-explicit-any */

const ME_COLUMNS =
  "id, auth_user_id, display_name, display_name_he, email, phone, role, status, avatar_path, avatar_version, last_best_of, preferred_lang, email_notifications, club_night_reminders, admin_alert_emails, admin_match_emails, text_size";

/** The logged-in player (re-read from the DB each request), or null. */
export const getMe = cache(async (): Promise<Me | null> => {
  const user = await getAuthUser();
  if (!user) return null;
  const { data } = await db().from("players").select(ME_COLUMNS).eq("auth_user_id", user.id).maybeSingle();
  return data ? toMe(data) : null;
});

export type LinkResult =
  /** firstLogin: an imported or admin-added player was just linked to this login. */
  | { status: "ok"; player: Me; firstLogin?: boolean }
  | { status: "deactivated" }
  | { status: "needs_profile" };

/** §7 steps 1–3: find by login, else link an admin-entered email, else the caller must sign up. */
export async function linkOrCreatePlayer(user: AuthUser): Promise<LinkResult> {
  const byAuth = await db().from("players").select(ME_COLUMNS).eq("auth_user_id", user.id).maybeSingle();
  if (byAuth.data) {
    return byAuth.data.status === "deactivated" ? { status: "deactivated" } : { status: "ok", player: toMe(byAuth.data) };
  }
  if (!user.email) return { status: "needs_profile" };
  const byEmail = await db()
    .from("players")
    .select(ME_COLUMNS)
    .eq("email", user.email)
    .is("auth_user_id", null)
    .is("merged_into", null)
    .maybeSingle();
  if (byEmail.data) {
    if (byEmail.data.status === "deactivated") return { status: "deactivated" };
    const linked = await db()
      .from("players")
      .update({ auth_user_id: user.id })
      .eq("id", byEmail.data.id)
      .is("auth_user_id", null)
      .select(ME_COLUMNS)
      .maybeSingle();
    if (linked.data) return { status: "ok", player: toMe(linked.data), firstLogin: true };
  }
  // A deactivated profile that already holds this email must never fall through to self-signup.
  const taken = await db().from("players").select("status").eq("email", user.email).maybeSingle();
  if (taken.data?.status === "deactivated") return { status: "deactivated" };
  return { status: "needs_profile" };
}

// ------------------------------------------------------------------ guards for Server Actions

export async function requirePlayer(): Promise<Me> {
  const me = await getMe();
  if (!me) throw new ActionError((await getAuthUser()) ? "needs_profile" : "not_logged_in");
  if (me.status !== "active") throw new ActionError("deactivated");
  return me;
}

export async function requireAdmin(): Promise<Me> {
  const me = await requirePlayer();
  if (me.role !== "admin") throw new ActionError("not_admin");
  return me;
}

// ------------------------------------------------------------------ guards for pages

/** For protected pages: sends to /login or /welcome with ?next=. */
export async function requirePlayerPage(next: string): Promise<Me> {
  const user = await getAuthUser();
  const n = encodeURIComponent(safeNext(next));
  if (!user) redirect(`/login?next=${n}`);
  const me = await getMe();
  if (!me) redirect(`/welcome?next=${n}`);
  if (me.status !== "active") redirect(`/login?error=deactivated`);
  return me;
}

export async function requireAdminPage(next: string): Promise<Me> {
  const me = await requirePlayerPage(next);
  if (me.role !== "admin") redirect("/");
  return me;
}

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

/** Runs an action body, turning ActionError into { ok: false, error }. */
export async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof ActionError) return { ok: false, error: e.code };
    // Let Next's redirect/notFound control-flow errors through.
    if (e && typeof e === "object" && "digest" in e) throw e;
    console.error(e);
    return { ok: false, error: "unknown" };
  }
}
