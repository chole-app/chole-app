import { Suspense } from "react";
import { ActiveNowGate } from "@/components/active-now-gate";
import { NavTracker } from "@/components/back-button";
import { FireworksHost } from "@/components/ball-fireworks";
import { BottomNav, BottomNavView } from "@/components/bottom-nav";
import { InstallPrompt } from "@/components/install-prompt";
import { LegalLinks } from "@/components/legal-links";
import { ScrollRestore } from "@/components/scroll-restore";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { getMe } from "@/server/auth";
import { canSeeCompetition, competitionIsPublic } from "@/server/competition";
import { countAwaitingMe } from "@/server/queries";

export default async function AppLayout({ children }: LayoutProps<"/[lang]">) {
  // Cached, so the static shell already has the right number of tabs once the competition is public.
  const competition = await competitionIsPublic();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-4 pb-28">
        {children}
        <LegalLinks />
      </main>
      <Suspense fallback={<BottomNavView path={null} competition={competition} />}>
        <NavWithBadge />
      </Suspense>
      <Toaster position="top-center" />
      <FireworksHost />
      <ScrollRestore />
      <Suspense fallback={null}>
        <NavTracker />
      </Suspense>
      <Suspense fallback={null}>
        <InstallPromptGate />
      </Suspense>
      <Suspense fallback={null}>
        <ActiveNowGate />
      </Suspense>
    </>
  );
}

/** In-app badge: matches waiting for *my* confirmation. */
async function NavWithBadge() {
  const me = await getMe();
  if (!me) return <BottomNav competition={await competitionIsPublic()} />;
  const [n, competition] = await Promise.all([countAwaitingMe(me.id), canSeeCompetition(me)]);
  return <BottomNav badge={n} meId={me.id} competition={competition} />;
}

async function InstallPromptGate() {
  const me = await getMe();
  return <InstallPrompt signedIn={!!me} />;
}
