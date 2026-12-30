"use client";

import { useEffect } from "react";
import { AppLink as Link } from "@/components/app-link";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { reloadIfStaleAction } from "@/lib/action-client";

export function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  const { t } = useT();
  useEffect(() => {
    if (reloadIfStaleAction(error)) return;
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl font-bold">{t.errors.somethingWrong}</h1>
      <p className="text-sm text-muted-foreground">{t.common.error}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button onClick={() => retry()}>{t.errors.tryAgain}</Button>
        <Button asChild variant="outline">
          <Link href="/">{t.errors.goHome}</Link>
        </Button>
      </div>
    </main>
  );
}
