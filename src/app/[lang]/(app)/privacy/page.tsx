import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";
import { dictFor, isLocale, type Locale } from "@/lib/i18n";
import { privacyPolicy, LEGAL_UPDATED } from "@/lib/legal";
import { previewMetadata } from "@/lib/site";
import { getClubDetails } from "@/server/club-details";
import { competitionIsPublic } from "@/server/competition";
import { getLocale } from "@/server/i18n";

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const { lang } = await params;
  const locale: Locale = isLocale(lang) ? lang : "he";
  const t = dictFor(locale);
  return previewMetadata(locale, { title: t.legal.privacy, description: t.meta.description, path: "/privacy" });
}

export default async function Page() {
  const [locale, prizes, club] = await Promise.all([getLocale(), competitionIsPublic(), getClubDetails()]);
  return <LegalPage doc={privacyPolicy(locale, { club, prizes })} updated={LEGAL_UPDATED} />;
}
