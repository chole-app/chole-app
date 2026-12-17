import { Suspense } from "react";
import { NavTracker } from "@/components/back-button";
import { BottomNav, BottomNavView } from "@/components/bottom-nav";
import { InstallPrompt } from "@/components/install-prompt";
import { ScrollRestore } from "@/components/scroll-restore";
import { SiteHeader } from "@/components/site-header";
import { Toaster } from "@/components/ui/sonner";
import { getMe } from "@/server/auth";
import { getOpenMatchesFor } from "@/server/queries";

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
    </>
  );
}

/** In-app badge: matches waiting for *my* confirmation. */
async function NavWithBadge() {
  const me = await getMe();
  if (!me) return <BottomNav />;
  const open = await getOpenMatchesFor(me.id);
  const n = open.filter((m) => m.status === "pending" && m.submittedBy !== me.id).length;
  return <BottomNav badge={n} />;
}

async function InstallPromptGate() {
  const me = await getMe();
  return <InstallPrompt signedIn={!!me} />;
}
