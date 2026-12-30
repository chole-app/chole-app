"use client";

import { AppLink as Link } from "@/components/app-link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface AdminTab {
  href: string;
  label: string;
  /** Shown after the label; `alert` makes it red (e.g. open disputes). */
  count?: number;
  alert?: boolean;
}

/** The admin section tabs, with the current page highlighted. */
export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "") || "/";
  return (
    // Three in a row on phones: in one row the tabs are wider than the screen.
    <nav className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1 text-sm sm:flex lg:max-w-2xl">
      {tabs.map((tab) => {
        const active = tab.href === "/admin" ? path === "/admin" : path.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-center transition-colors sm:whitespace-nowrap",
              active ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60",
            )}
          >
            {tab.label}
            {tab.count ? (
              <span
                className={cn(
                  "min-w-5 rounded-full px-1.5 text-center text-[0.6875rem] leading-5 tabular-nums",
                  tab.alert ? "bg-destructive text-white" : "bg-muted-foreground/15",
                )}
              >
                {tab.count}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
