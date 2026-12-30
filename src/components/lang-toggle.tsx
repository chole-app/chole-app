"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { reloadIfStaleAction } from "@/lib/action-client";
import { localizedPath, stripLocale } from "@/lib/site";
import { setLang } from "@/server/actions/prefs";
import { useT } from "./i18n-provider";

export function LangToggle({ className }: { className?: string }) {
  const { t, locale } = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      className={className}
      disabled={pending}
      aria-label={t.lang.label}
      onClick={() =>
        start(async () => {
          const next = locale === "he" ? "en" : "he";
          try {
            await setLang(next);
          } catch (err) {
            if (reloadIfStaleAction(err)) return;
            console.error(err);
          }
          // Full load of the same page in the other language (/en/... or unprefixed): the language is
          // part of the route, so cached client routes must go.
          const { pathname, search, hash } = window.location;
          window.location.assign(localizedPath(next, stripLocale(pathname)) + search + hash);
        })
      }
    >
      {t.lang.toggle}
    </Button>
  );
}
