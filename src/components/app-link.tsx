"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { localizedPath } from "@/lib/site";
import { useT } from "./i18n-provider";

/**
 * Internal link that keeps English URLs under /en/... (Hebrew stays unprefixed). Aligning link hrefs
 * with the browser URL prevents Next.js optimistic routing from predicting /matches as /[lang].
 */
export function AppLink({ href, ...props }: ComponentProps<typeof Link>) {
  const { locale } = useT();
  const nextHref =
    typeof href === "string" && href.startsWith("/") && !href.startsWith("//") ? localizedPath(locale, href) : href;
  return <Link href={nextHref} {...props} />;
}
