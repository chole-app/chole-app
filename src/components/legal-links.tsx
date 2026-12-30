import { AppLink as Link } from "@/components/app-link";
import { getT } from "@/server/i18n";

/** At the bottom of every page. */
export async function LegalLinks() {
  const { t } = await getT();
  return (
    <footer className="mt-10 flex justify-center gap-4 text-xs text-muted-foreground">
      <Link href="/terms" className="underline underline-offset-4">
        {t.legal.terms}
      </Link>
      <Link href="/privacy" className="underline underline-offset-4">
        {t.legal.privacy}
      </Link>
    </footer>
  );
}
