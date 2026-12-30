import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { safeNext } from "@/lib/next-param";
import { getAuthUser, getMe } from "@/server/auth";
import { getT } from "@/server/i18n";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/[lang]/login">) {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t.login.title}</h1>
        <p className="text-muted-foreground">{t.login.subtitle}</p>
      </div>
      <Suspense>
        <Form searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-muted-foreground">{t.legal.loginNote}</p>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/[lang]/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNext(typeof sp.next === "string" ? sp.next : "/");
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const user = await getAuthUser();
  const me = user ? await getMe() : null;
  if (!error && user) {
    if (!me) redirect(`/welcome?next=${encodeURIComponent(next)}`);
    if (me.status === "active") redirect(next);
  }
  const deactivated = me?.status === "deactivated";
  return (
    <LoginForm
      next={next}
      initialError={error ?? (deactivated ? "deactivated" : undefined)}
      signedInDeactivated={deactivated}
    />
  );
}
