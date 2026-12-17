"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { localizedPath, stripLocale } from "@/lib/site";
import { useT } from "./i18n-provider";

/**
 * Keeps the language in the address bar: /en/... on English pages, no prefix on Hebrew ones.
 * Internal links stay unprefixed (proxy.ts renders them by the cookie); after each navigation this
 * rewrites the URL in place with history.replaceState, which Next.js syncs with its router. A link
 * copied from the browser, a reload or a WhatsApp preview then all get the same language.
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
