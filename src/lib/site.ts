import type { Metadata } from "next";
import type { Locale } from "./i18n";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://chole.club";

/**
 * The public URL of a page: English under /en, Hebrew (the default, which link-preview bots get)
 * without a prefix. Internal English links carry /en directly (AppLink), and LocaleUrl keeps the
 * address bar in sync after server redirects.
 */
export const stripLocale = (path: string) => {
  const stripped = path.replace(/^\/(he|en)(?=\/|\?|#|$)/, "");
  return !stripped || stripped.startsWith("?") || stripped.startsWith("#") ? `/${stripped}` : stripped;
};

export const localizedPath = (locale: Locale, path: string) => {
  const clean = stripLocale(path);
  if (locale !== "en") return clean;
  return clean === "/" ? "/en" : clean.startsWith("/?") || clean.startsWith("/#") ? `/en${clean.slice(1)}` : `/en${clean}`;
};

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
