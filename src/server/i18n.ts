import "server-only";
import { lang } from "next/root-params";
import { type Dict, dictFor, isLocale, type Locale } from "@/lib/i18n";

/** UI language for this render, from the hidden /[lang] root segment (set by proxy.ts from the cookie). */
export async function getLocale(): Promise<Locale> {
  const l = await lang();
  return isLocale(l) ? l : "he";
}

export async function getT(): Promise<{ t: Dict; locale: Locale }> {
  const locale = await getLocale();
  return { t: dictFor(locale), locale };
}
