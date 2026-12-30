"use client";

import { useSyncExternalStore } from "react";
import { useT } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

const subscribe30s = (cb: () => void) => {
  const id = setInterval(cb, 30_000);
  return () => clearInterval(id);
};
const snapshot30s = () => Math.floor(Date.now() / 30_000) * 30_000;
const serverSnapshot = () => null;

/** Current time on the client, re-read every 30 s; null during server render (no clock in the shell). */
function useNow(): number | null {
  return useSyncExternalStore(subscribe30s, snapshot30s, serverSnapshot);
}

/** Live "You can dispute this result for another 23h 5m"; nothing once the time is up. */
export function DisputeCountdown({ at, className }: { at: string; className?: string }) {
  const { t } = useT();
  const now = useNow();
  if (now === null) return null;
  const ms = new Date(at).getTime() - now;
  if (ms <= 0) return null;
  const m = Math.max(1, Math.floor(ms / 60_000));
  return <p className={cn("text-sm text-muted-foreground", className)}>{t.matches.disputeUntil(Math.floor(m / 60), m % 60)}</p>;
}

/** Live "Auto-confirms in 5h 12m"; under an hour just "12m", and "any moment" in the last minute. */
export function Countdown({ at, className }: { at: string; className?: string }) {
  const { t } = useT();
  const now = useNow();
  if (now === null) return null;
  const ms = new Date(at).getTime() - now;
  const cls = cn("text-sm text-muted-foreground", className);
  if (ms < 60_000) return <span className={cls}>{t.matches.autoConfirmSoon}</span>;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return <span className={cls}>{t.matches.autoConfirmIn(h, m)}</span>;
}
