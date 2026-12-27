"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { isEmail, normalizeEmail, normalizePhone } from "@/lib/contact";
import { safeNext } from "@/lib/next-param";
import { updateTag } from "next/cache";
import { db } from "../db";
import { getAuthUser, getMe, linkOrCreatePlayer } from "../auth";
import { emailAdmins, notifyFirstLogin } from "../email";
import { adminIds, pushTo } from "../push";
import { authClient } from "../supabase-auth";
import { getLocaleFromCookie } from "./locale";

export type AuthState = { error?: string };

export async function sendCode(email: string): Promise<AuthState> {
  const e = normalizeEmail(email);
  if (!isEmail(e)) return { error: "invalid_email" };
  const supabase = await authClient();
  const { error } = await supabase.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
  if (error) {
    if (error.status === 429 || /rate|seconds/i.test(error.message)) return { error: "rate_limited" };
    console.error("signInWithOtp", error.message);
    return { error: "unknown" };
  }
  return {};
}

export async function verifyCode(email: string, token: string, next: string): Promise<AuthState> {
  const e = normalizeEmail(email);
  const code = token.replace(/\D/g, "");
  if (code.length !== 6) return { error: "invalid_code" };
  const supabase = await authClient();
  const { data, error } = await supabase.auth.verifyOtp({ email: e, token: code, type: "email" });
  if (error || !data.user) return { error: "invalid_code" };

  const result = await linkOrCreatePlayer({ id: data.user.id, email: normalizeEmail(data.user.email ?? e) });
  const target = safeNext(next);
  if (result.status === "deactivated") {
    await supabase.auth.signOut();
    return { error: "deactivated" };
  }
  if (result.status === "needs_profile") redirect(`/welcome?next=${encodeURIComponent(target)}`);
  updateTag("ratings"); // "registered" changed for a linked player
  // First login of an imported player: tell the admins, and show them the history that's already here.
  if (result.firstLogin) {
    after(() => notifyFirstLogin(result.player));
    redirect(`/hello?next=${encodeURIComponent(target)}`);
  }
  redirect(target);
}

export async function signOut(endpoint?: string | null) {
  const me = await getMe();
  if (me && endpoint) await db().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("player_id", me.id);
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect("/");
}

export type WelcomeState = { error?: string; field?: string };

/** §7 step 3: self-signup. Active immediately, provisional at 1500. */
export async function createProfile(_: WelcomeState, form: FormData): Promise<WelcomeState> {
  const user = await getAuthUser();
  if (!user) redirect("/login");
  const next = safeNext(String(form.get("next") ?? "/"));

  const existing = await linkOrCreatePlayer(user);
  if (existing.status === "ok") {
    if (existing.firstLogin) {
      updateTag("ratings");
      after(() => notifyFirstLogin(existing.player));
      redirect(`/hello?next=${encodeURIComponent(next)}`);
    }
    redirect(next);
  }
  if (existing.status === "deactivated") return { error: "deactivated" };

  const nameEn = String(form.get("name_en") ?? "").trim().replace(/\s+/g, " ");
  const nameHe = String(form.get("name_he") ?? "").trim().replace(/\s+/g, " ");
  const phoneRaw = String(form.get("phone") ?? "").trim();
  if (!nameEn && !nameHe) return { error: "name_required", field: "name_en" };
  if (nameEn.length > 60 || nameHe.length > 60) return { error: "name_required", field: "name_en" };
  // Required: match updates between players go through WhatsApp.
  if (!phoneRaw) return { error: "phone_required", field: "phone" };
  const phone = normalizePhone(phoneRaw);
  if (!phone) return { error: "invalid_phone", field: "phone" };

  const lang = await getLocaleFromCookie();
  const { data, error } = await db()
    .from("players")
    .insert({
      display_name: nameEn || nameHe,
      display_name_he: nameHe || null,
      phone,
      email: user.email || null,
      auth_user_id: user.id,
      preferred_lang: lang,
    })
    .select("id, display_name, display_name_he")
    .single();
  if (error) {
    // Unique email/auth clash: someone linked in parallel. Re-run the link step.
    const again = await linkOrCreatePlayer(user);
    if (again.status === "ok") redirect(next);
    console.error("createProfile", error.message);
    return { error: "unknown" };
  }

  updateTag("ratings");
  after(async () => {
    const admins = (await adminIds()).filter((id) => id !== data.id);
    const who = { displayName: data.display_name, displayNameHe: data.display_name_he };
    await Promise.all([
      pushTo(admins, (t, name) => ({ title: t.push.newPlayer(name(who)), url: "/admin/players" })),
      emailAdmins(
        "admin",
        (t, name) => ({
          title: t.push.newPlayer(name(who)),
          body: user.email ? t.push.newPlayerBody(user.email) : undefined,
          url: `/players/${data.id}`,
        }),
        { except: [data.id] },
      ),
    ]);
  });
  // Next: an optional profile photo, then on to where they were going.
  redirect(`/welcome/photo?next=${encodeURIComponent(next)}`);
}
