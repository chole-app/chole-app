import type { Metadata } from "next";
import { Suspense } from "react";
import { LegalPage } from "@/components/legal-page";
import { PageLoader } from "@/components/ping-pong-loader";
import { PRIZE_TERMS_UPDATED, prizeTerms } from "@/lib/prize-terms";
import { getClubDetails } from "@/server/club-details";
import { competitionPage, isClubStaff } from "@/server/competition";
import { getLocale } from "@/server/i18n";
import { getClubRules } from "@/server/queries";

export const metadata: Metadata = { title: "Prize terms" };

export default function PrizeTermsPage() {
  return (
    <Suspense fallback={<PageLoader className="h-[600px]" />}>
      <Terms />
    </Suspense>
  );
}

async function Terms() {
  const [locale, { disputeHours }, club, { me }] = await Promise.all([getLocale(), getClubRules(), getClubDetails(), competitionPage()]);
  const staff = await isClubStaff(me);
  return <LegalPage doc={prizeTerms(locale, disputeHours, club, staff)} updated={PRIZE_TERMS_UPDATED} back="/prizes" />;
}
