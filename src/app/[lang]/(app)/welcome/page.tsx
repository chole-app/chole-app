import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { safeNext } from "@/lib/next-param";
import { getAuthUser, linkOrCreatePlayer } from "@/server/auth";
import { notifyFirstLogin } from "@/server/email";
import { getT } from "@/server/i18n";
import { WelcomeForm } from "./welcome-form";

export default async function WelcomePage({ searchParams }: PageProps<"/[lang]/welcome">) {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t.welcome.title}</h1>
        <p className="text-muted-foreground">{t.welcome.subtitle}</p>
      </div>
      <Suspense>
        <Gate searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Gate({ searchParams }: { searchParams: PageProps<"/[lang]/welcome">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const user = await getAuthUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  const link = await linkOrCreatePlayer(user);
  if (link.status === "ok") {
    if (link.firstLogin) {
      after(async () => {
        revalidateTag("ratings", { expire: 0 });
        await notifyFirstLogin(link.player);
      });
      redirect(`/hello?next=${encodeURIComponent(next)}`);
    }
    redirect(next);
  }
  if (link.status === "deactivated") redirect("/login?error=deactivated");
  return <WelcomeForm next={next} />;
}
