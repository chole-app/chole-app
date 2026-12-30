import { BackButton } from "@/components/back-button";
import { formatDay } from "@/lib/i18n";
import type { LegalDoc } from "@/lib/legal";
import { getT } from "@/server/i18n";

/** Terms of use, privacy policy and prize terms. `updated`: 'YYYY-MM-DD'. */
export async function LegalPage({ doc, updated, back = "/" }: { doc: LegalDoc; updated: string; back?: string }) {
  const { t } = await getT();
  return (
    <article className="space-y-6">
      <BackButton fallback={back} />
      <div>
        <h1 className="text-xl font-bold">{doc.title}</h1>
        <p className="text-sm text-muted-foreground">{t.legal.updated(formatDay(t, updated))}</p>
      </div>
      {doc.sections.map(({ heading, items }) => (
        <section key={heading} className="space-y-2">
          <h2 className="font-semibold">{heading}</h2>
          <ul className="list-disc space-y-1.5 ps-5 text-[0.9375rem] leading-relaxed">
            {items.map((x) => (
              <li key={x} className="wrap-anywhere">
                {x}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
