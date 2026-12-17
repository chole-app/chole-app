import "server-only";
import { cookies } from "next/headers";
import { isLocale, LANG_COOKIE, type Locale } from "@/lib/i18n";

/** Server Actions can't read next/root-params; they read the same cookie the proxy uses. */
export async function getLocaleFromCookie(): Promise<Locale> {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLocale(v) ? v : "he";
}
