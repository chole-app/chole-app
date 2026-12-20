"use server";

import { cookies } from "next/headers";
import { after } from "next/server";
import { isLocale, LANG_COOKIE } from "@/lib/i18n";
import { db } from "../db";
import { getAuthUser } from "../auth";

/** Language toggle: sets the cookie the proxy reads; when logged in also saves it for push texts. */
export async function setLang(locale: string) {
  if (!isLocale(locale)) return;
  (await cookies()).set(LANG_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  // Saving it for push texts can wait: the page reloads in the new language as soon as the cookie is set.
  // getAuthUser() (a local JWT check) runs first: it calls connection(), which after() doesn't allow.
  const user = await getAuthUser();
  if (!user) return;
  after(async () => {
    await db()
      .from("players")
      .update({ preferred_lang: locale })
      .eq("auth_user_id", user.id)
      .neq("preferred_lang", locale); // not null in the schema; skip a no-op write
  });
}
