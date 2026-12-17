"use client";

import { createContext, use, type ReactNode } from "react";
import { type Dict, dictFor, type Locale, nameIn } from "@/lib/i18n";

// Dictionaries contain functions, which can't cross the server→client boundary, so the client imports
// them itself and only the locale string is passed down.
const Ctx = createContext<Locale>("he");

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <Ctx value={locale}>{children}</Ctx>;
}

export function useT(): { t: Dict; locale: Locale; name: (p: { displayName: string; displayNameHe?: string | null }) => string } {
  const locale = use(Ctx);
  return { t: dictFor(locale), locale, name: (p) => nameIn(p, locale) };
}
