import type { Metadata } from "next";
import { Suspense } from "react";
import { PageLoader } from "@/components/ping-pong-loader";
import { nameIn } from "@/lib/i18n";
import { safeNext } from "@/lib/next-param";
import { requirePlayerPage } from "@/server/auth";
import { avatarUrl } from "@/server/db";
import { getT } from "@/server/i18n";
import { SignupPhoto } from "../photo-step";

export const metadata: Metadata = { title: "Welcome" };

// Right after a new player creates their profile (createProfile sends them here): an optional photo.
export default function WelcomePhotoPage({ searchParams }: PageProps<"/[lang]/welcome/photo">) {
  return (
    <Suspense fallback={<PageLoader className="h-96" />}>
      <Photo searchParams={searchParams} />
    </Suspense>
  );
}

async function Photo({ searchParams }: { searchParams: PageProps<"/[lang]/welcome/photo">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const [me, { locale }] = await Promise.all([
    requirePlayerPage(`/welcome/photo?next=${encodeURIComponent(next)}`),
    getT(),
  ]);
  return <SignupPhoto id={me.id} name={nameIn(me, locale)} avatarUrl={avatarUrl(me.avatarPath, me.avatarVersion)} next={next} />;
}
