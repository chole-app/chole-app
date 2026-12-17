"use server";

import { cookies } from "next/headers";
import { isLocale, LANG_COOKIE } from "@/lib/i18n";
import { db } from "../db";
import { getMe } from "../auth";

/** Language toggle: sets the cookie the proxy reads; when logged in also saves it for push texts. */
export async function setLang(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LANG_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const me = await getMe();
  if (me && me.preferredLang !== locale) await db().from("players").update({ preferred_lang: locale }).eq("id", me.id);
}
