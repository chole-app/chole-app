"use client";

import { ListOrdered, PlusCircle, Swords, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";

export function BottomNav({ badge = 0, meId }: { badge?: number; meId?: string }) {
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "") || "/";
  return <BottomNavView path={path} badge={badge} meId={meId} />;
}

/** Hook-free view: also the static-shell fallback (no URL access while prerendering). */
export function BottomNavView({ path, badge = 0, meId }: { path: string | null; badge?: number; meId?: string }) {
  const { t } = useT();
  const p = path ?? "";
  const items = [
    { href: "/", label: t.nav.ladder, icon: ListOrdered, active: p === "/" },
    { href: "/log", label: t.nav.log, icon: PlusCircle, active: p === "/log" || p.startsWith("/log/") },
    { href: "/matches", label: t.nav.matches, icon: Swords, active: p.startsWith("/matches"), badge },
    // Straight to my profile when known: /me is a redirect (an extra round trip). Logged out, /me asks to log in.
    { href: meId ? `/players/${meId}` : "/me", label: t.nav.profile, icon: UserRound, active: p.startsWith("/players") || p === "/me" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {items.map(({ href, label, icon: Icon, active, badge: n }) => (
          <li key={href}>
            <Link
              href={href}
              className={cn(
                "relative flex flex-col items-center gap-0.5 py-2 text-xs",
                active ? "text-accent font-medium" : "text-muted-foreground",
              )}
            >
              <Icon className="size-6" aria-hidden />
              {label}
              {n ? (
                <span className="absolute top-1 start-1/2 ms-2 min-w-4 rounded-full bg-destructive px-1 text-[0.625rem] leading-4 text-white">
                  {n}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
