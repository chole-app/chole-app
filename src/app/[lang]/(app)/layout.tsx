import { Suspense } from "react";
import { ActiveNowGate } from "@/components/active-now-gate";
import { NavTracker } from "@/components/back-button";
import { BottomNav, BottomNavView } from "@/components/bottom-nav";
import { InstallPrompt } from "@/components/install-prompt";
import { ScrollRestore } from "@/components/scroll-restore";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { getMe } from "@/server/auth";
import { countAwaitingMe } from "@/server/queries";

export default function AppLayout({ children }: LayoutProps<"/[lang]">) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-4 pb-28">
        {children}
      </main>
      <Suspense fallback={<BottomNavView path={null} />}>
        <NavWithBadge />
      </Suspense>
      <Toaster position="top-center" />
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
  if (!me) return <BottomNav />;
  const n = await countAwaitingMe(me.id);
  return <BottomNav badge={n} meId={me.id} />;
}

async function InstallPromptGate() {
  const me = await getMe();
  return <InstallPrompt signedIn={!!me} />;
}
