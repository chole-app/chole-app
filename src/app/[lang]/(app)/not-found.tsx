import { AppLink as Link } from "@/components/app-link";
import { getT } from "@/server/i18n";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-bold">{t.errors.notFound}</h1>
      <Link href="/" className="text-accent underline">
        {t.errors.goHome}
      </Link>
    </main>
  );
}
