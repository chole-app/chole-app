"use client";

import { ArrowLeft } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";

// Whether this tab has moved between pages of the app since it loaded. Back goes to the previous page
// only then (keeping its filters and scroll); a page opened from a link (WhatsApp, email) has nowhere
// in the app to go back to, so it goes to the fallback instead of leaving the app.
let inAppPages = 0;
let skipNextNav = false;

/** Marks the next route transition as a history replace so NavTracker does not inflate inAppPages. */
export function markReplaceNav() {
  skipNextNav = true;
}

/** Mounted once in the app layout: counts page changes. */
export function NavTracker() {
  const path = usePathname();
  useEffect(() => {
    if (skipNextNav) {
      skipNextNav = false;
      return;
    }
    inAppPages++;
  }, [path]);
  return null;
}

export function BackButton({ fallback, className }: { fallback: string; className?: string }) {
  const { t } = useT();
  const router = useRouter();
  return (
    <Link
      href={fallback}
      onClick={(e) => {
        if (inAppPages > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      className={cn("inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground", className)}
    >
      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
      {t.common.back}
    </Link>
  );
}
