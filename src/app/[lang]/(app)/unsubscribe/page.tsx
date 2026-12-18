import type { Metadata } from "next";
import { Suspense } from "react";
import { dictFor, isLocale } from "@/lib/i18n";
import { getT } from "@/server/i18n";
import { UnsubscribeForm } from "./unsubscribe-form";

export async function generateMetadata({ params }: PageProps<"/[lang]/unsubscribe">): Promise<Metadata> {
  const { lang } = await params;
  return { title: dictFor(isLocale(lang) ? lang : "he").unsubscribe.title, robots: { index: false } };
}

export default async function UnsubscribePage({ searchParams }: PageProps<"/[lang]/unsubscribe">) {
  const { t } = await getT();
  return (
    <div className="mx-auto max-w-sm space-y-4 pt-6">
      <h1 className="text-2xl font-bold">{t.unsubscribe.title}</h1>
      <Suspense>
        <Form searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Form({ searchParams }: { searchParams: PageProps<"/[lang]/unsubscribe">["searchParams"] }) {
  const sp = await searchParams;
  const p = typeof sp.p === "string" ? sp.p : "";
  const token = typeof sp.t === "string" ? sp.t : "";
  return <UnsubscribeForm playerId={p} token={token} kind={sp.k === "admin" || sp.k === "matches" ? sp.k : "notify"} />;
}
