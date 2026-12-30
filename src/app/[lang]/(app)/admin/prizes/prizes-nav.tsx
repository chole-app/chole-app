"use client";

import { usePathname } from "next/navigation";
import { AppLink as Link } from "@/components/app-link";
import { cn } from "@/lib/utils";

/** The pages inside Admin → Prizes. */
export function PrizesNav({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "");
  return (
    <nav className="flex gap-5 border-b text-sm">
      {items.map((x) => (
        <Link
          key={x.href}
          href={x.href}
          aria-current={path === x.href ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 px-0.5 py-2",
            path === x.href ? "border-accent font-semibold" : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
