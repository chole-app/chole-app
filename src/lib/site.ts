import type { Metadata } from "next";
import type { Locale } from "./i18n";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://chole.club";

/**
 * The public URL of a page: English under /en, Hebrew (the default, which link-preview bots get)
 * without a prefix. This is what the address bar shows (LocaleUrl), so copied links keep their language.
 */
export const localizedPath = (locale: Locale, path: string) =>
  locale === "en" ? `/en${path === "/" ? "" : path}` : path;

/** The path without a /he or /en prefix. */
export const stripLocale = (path: string) => path.replace(/^\/(he|en)(?=\/|$)/, "") || "/";

/** Open Graph tags for link previews (WhatsApp, Telegram, iMessage…), in the page's language. */
export function previewMetadata(
  locale: Locale,
  { title, description, path }: { title?: string; description: string; path?: string },
): Metadata {
  return {
    ...(title ? { title } : {}),
    description,
    // Only pages that pass their path get a URL; a layout-wide one would point every page at "/".
    ...(path
      ? {
          alternates: {
            canonical: localizedPath(locale, path),
            languages: { he: localizedPath("he", path), en: localizedPath("en", path) },
          },
        }
      : {}),
    openGraph: {
      type: "website",
      siteName: "Chole Rank",
      locale: locale === "he" ? "he_IL" : "en_US",
      ...(path ? { url: localizedPath(locale, path) } : {}),
      title: title ?? "Chole Rank",
      description,
      images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Chole Rank" }],
    },
  };
}
