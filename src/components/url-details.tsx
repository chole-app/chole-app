"use client";

import { useUrlString } from "@/lib/url-state";

/** A <details> whose open state is kept in the URL (?param=1), so a reload keeps it open. */
export function UrlDetails({
  param,
  className,
  children,
}: {
  param: string;
  className?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useUrlString(param);
  return (
    <details
      className={className}
      open={open === "1"}
      onToggle={(e) => {
        const now = e.currentTarget.open ? "1" : "";
        if (now !== open) setOpen(now);
      }}
    >
      {children}
    </details>
  );
}
