import { AppLink as Link } from "@/components/app-link";
import { getT } from "@/server/i18n";

export default async function MatchNotFound() {
  const { t } = await getT();
  return (
    <div className="space-y-3 pt-10 text-center">
      <h1 className="text-xl font-bold">{t.matches.notFound}</h1>
      <p className="text-muted-foreground">{t.matches.notFoundBody}</p>
      <Link href="/matches" className="text-accent underline">
        {t.matches.title}
      </Link>
    </div>
  );
}
