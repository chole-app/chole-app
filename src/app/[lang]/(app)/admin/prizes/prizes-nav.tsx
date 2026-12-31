"use client";

import { usePathname } from "next/navigation";
import { AppLink as Link } from "@/components/app-link";
import { cn } from "@/lib/utils";

/** The pages inside Admin → Prizes. */
export function PrizesNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "");
  return (
    // Scrolls sideways on phones too narrow for all four.
    <nav className="flex gap-3.5 overflow-x-auto text-sm whitespace-nowrap shadow-[inset_0_-1px_0_var(--border)] [scrollbar-width:none] sm:gap-5">
      {items.map((x) => (
        <Link
          key={x.href}
          href={x.href}
          aria-current={path === x.href ? "page" : undefined}
          className={cn(
            "border-b-2 px-0.5 py-2",
            path === x.href ? "border-accent font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
