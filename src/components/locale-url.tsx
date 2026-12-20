"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { localizedPath, stripLocale } from "@/lib/site";
import { useT } from "./i18n-provider";

/**
 * Keeps the language in the address bar: /en/... on English pages, no prefix on Hebrew ones.
 * Internal English links already carry /en/... (AppLink); this syncs the URL in place after server
 * redirects (which don't know the client's prefix), so a copied link, reload or WhatsApp preview all
 * get the same language.
 */
export function LocaleUrl() {
  const { locale } = useT();
  const pathname = usePathname();
  useEffect(() => {
    const { pathname: current, search, hash } = window.location;
    const want = localizedPath(locale, stripLocale(current));
    if (want !== current) window.history.replaceState(null, "", want + search + hash);
  }, [locale, pathname]);
  return null;
}
