"use client";

import { cn } from "cn";
import { useT } from "@/components/i18n-provider";

/**
 * A table tennis rally: two paddles, a net and a ball that bounces on each side of the table.
 * Pure SVG + CSS (globals.css, `.pp-*`), so it plays in the server-rendered HTML before any JS runs.
 * The SVG is drawn left-to-right on purpose (a rally looks the same in RTL).
 */
export function PingPong({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" className={cn("pp", className)} aria-hidden="true">
      {/* table + net */}
      <rect x="14" y="48" width="92" height="3" rx="1.5" className="fill-chart-3" />
      <rect x="22" y="51" width="2" height="7" className="fill-chart-3/60" />
      <rect x="96" y="51" width="2" height="7" className="fill-chart-3/60" />
      <rect x="59.25" y="40" width="1.5" height="8" rx="0.75" className="fill-muted-foreground" />
      {/* paddles: head + handle, pivoting at the handle */}
      <g className="pp-paddle pp-paddle-l">
        <rect x="6.5" y="36" width="3" height="9" rx="1.5" className="fill-primary" />
        <ellipse cx="8" cy="28" rx="6" ry="8" className="fill-loss" />
      </g>
      <g className="pp-paddle pp-paddle-r">
        <rect x="110.5" y="36" width="3" height="9" rx="1.5" className="fill-primary" />
        <ellipse cx="112" cy="28" rx="6" ry="8" className="fill-primary" />
      </g>
      {/* ball: x and y animate on separate groups so the arc and the bounce stay independent */}
      <g className="pp-ball-x">
        <g className="pp-ball-y">
          <circle cx="0" cy="0" r="3" className="fill-accent" />
        </g>
      </g>
    </svg>
  );
}

/** A block-level loading state for Suspense fallbacks: the rally, centred, in roughly the space the content will take. */
export function PageLoader({ className }: { className?: string }) {
  const { t } = useT();
  return (
    <div role="status" className={cn("flex min-h-48 flex-col items-center gap-2 pt-16", className)}>
      <PingPong className="w-28" />
      <span className="text-xs text-muted-foreground">{t.common.loading}</span>
    </div>
  );
}

/** Inline, for buttons: a small rally next to the "Loading…" text. */
export function ButtonLoading() {
  const { t } = useT();
  return (
    <span className="inline-flex items-center gap-2">
      <PingPong className="pp-mono h-5 w-10" />
      {t.common.loading}
    </span>
  );
}
