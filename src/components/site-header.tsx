import Image from "next/image";
import { AppLink as Link } from "@/components/app-link";
import { Suspense } from "react";
import { getMe } from "@/server/auth";
import { TextSizeSync } from "./text-size-sync";
import { getT } from "@/server/i18n";
import { LangToggle } from "./lang-toggle";
import { Button } from "./ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-2 px-4">
        <Link href="/" className="flex items-center gap-2" aria-label="Chole Rank">
          <Image src="/logo.png" alt="CHOLE" width={96} height={17} priority unoptimized className="h-4 w-auto" />
          <span className="text-sm font-semibold text-accent">RANK</span>
        </Link>
        <div className="flex items-center gap-1">
          <LangToggle />
          <Suspense fallback={<span className="w-16" />}>
            <HeaderAuth />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

async function HeaderAuth() {
  const [{ t }, me] = await Promise.all([getT(), getMe()]);
  if (!me || me.status !== "active") {
    return (
      <>
        <TextSizeSync size={0} />
        <Button asChild size="sm" variant="outline">
          <Link href="/login">{t.nav.login}</Link>
        </Button>
      </>
    );
  }
  return (
    <>
      <TextSizeSync size={me.textSize} />
      {me.role === "admin" && (
        <Button asChild size="sm" variant="ghost">
          <Link href="/admin">{t.nav.admin}</Link>
        </Button>
      )}
    </>
  );
}
