import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Rubik } from "next/font/google";
import { notFound } from "next/navigation";
import { Direction } from "radix-ui";
import { preconnect } from "react-dom";
import { dictFor, dirOf, isLocale, LOCALES } from "@/lib/i18n";
import { previewMetadata, SITE_URL } from "@/lib/site";
import { ActiveNow } from "@/components/active-now";
import { I18nProvider } from "@/components/i18n-provider";
import { LocaleUrl } from "@/components/locale-url";
import { TEXT_SIZE_SCRIPT } from "@/lib/text-size";
import { getLocale } from "@/server/i18n";
import "../globals.css";

// Rubik covers Hebrew and Latin (same font as cholesport.co.il).
const rubik = Rubik({ variable: "--font-sans", subsets: ["hebrew", "latin"] });

// Link previews (WhatsApp etc.) are in the page's language: shared links carry /en/ or /he/ (proxy.ts).
export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "he";
  return {
    ...base,
    metadataBase: new URL(SITE_URL),
    ...previewMetadata(locale, { description: dictFor(locale).meta.description }),
  };
}

const base: Metadata = {
  title: { default: "Chole Rank", template: "%s · Chole Rank" },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Chole Rank", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = { themeColor: "#df8927", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export async function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

// The language comes from the hidden root segment (proxy.ts rewrites by the `lang` cookie),
// so <html lang dir> is right on the first byte, with no flash.
export default async function RootLayout({ children }: LayoutProps<"/[lang]">) {
  const locale = await getLocale();
  if (!isLocale(locale)) notFound();
  const dir = dirOf(locale);
  // Player photos come from Supabase Storage: open that connection early.
  if (process.env.NEXT_PUBLIC_SUPABASE_URL) preconnect(process.env.NEXT_PUBLIC_SUPABASE_URL);
  return (
    <html lang={locale} dir={dir} className={`${rubik.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Text size before first paint (players.text_size, mirrored in a cookie). */}
        <script dangerouslySetInnerHTML={{ __html: TEXT_SIZE_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <Direction.DirectionProvider dir={dir}>
          <I18nProvider locale={locale}>
            <Suspense>
              <LocaleUrl />
              <ActiveNow />
            </Suspense>
            {children}
          </I18nProvider>
        </Direction.DirectionProvider>
      </body>
    </html>
  );
}
