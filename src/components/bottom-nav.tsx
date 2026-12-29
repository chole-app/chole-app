"use client";

import { ListOrdered, PlusCircle, Trophy, UserRound } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { PaddlesIcon } from "./paddles-icon";

interface NavItem {
  id: string;
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: boolean;
  badge?: number;
}

interface NavProps {
  badge?: number;
  meId?: string;
  /** Show the monthly competition's tab: to admins, and to everyone once it is switched on. */
  competition?: boolean;
}

export function BottomNav(props: NavProps) {
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "") || "/";
  return <BottomNavView path={path} {...props} />;
}

/** Hook-free view: also the static-shell fallback (no URL access while prerendering). */
export function BottomNavView({ path, badge = 0, meId, competition = false }: NavProps & { path: string | null }) {
  const { t } = useT();
  const p = path ?? "";
  const items: NavItem[] = [
    { id: "ladder", href: "/", label: t.nav.ladder, icon: ListOrdered, active: p === "/" },
    ...(competition
      ? [{ id: "competition", href: "/competition", label: t.competition.nav, icon: Trophy, active: p.startsWith("/competition") }]
      : []),
    { id: "log", href: "/log", label: t.nav.log, icon: PlusCircle, active: p === "/log" || p.startsWith("/log/") },
    { id: "matches", href: "/matches", label: t.nav.matches, icon: PaddlesIcon, active: p.startsWith("/matches"), badge },
    // Straight to my profile when known: /me is a redirect (an extra round trip). Logged out, /me asks to log in.
    { id: "profile", href: meId ? `/players/${meId}` : "/me", label: t.nav.profile, icon: UserRound, active: p.startsWith("/players") || p === "/me" },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 backdrop-blur pb-[env(safe-area-inset-bottom)]">
      <ul className={cn("mx-auto grid max-w-lg", competition ? "grid-cols-5" : "grid-cols-4")}>
        {items.map(({ id, href, label, icon: Icon, active, badge: n }) => (
          <li key={id}>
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
