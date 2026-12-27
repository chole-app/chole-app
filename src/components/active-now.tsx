"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

// Which players are active now (a match in the last hour), shared by every PlayerAvatar on the page.
// Kept outside React so pages stay cacheable and only the photos that change re-render.

const POLL_MS = 60_000;
/** Moving between pages refreshes too, but not more often than this. */
const MIN_GAP_MS = 15_000;

let until = new Map<string, number>();
const listeners = new Set<() => void>();
let expiry: ReturnType<typeof setTimeout> | undefined;
let lastFetch = -Infinity;

function publish(next: Map<string, number>) {
  until = next;
  listeners.forEach((l) => l());
  clearTimeout(expiry);
  if (next.size === 0) return;
  // Remove each line on time, even without a connection.
  expiry = setTimeout(
    () => {
      const now = Date.now();
      publish(new Map([...until].filter(([, t]) => t > now)));
    },
    Math.max(0, Math.min(...next.values()) - Date.now()) + 50,
  );
}

async function refresh() {
  if (document.hidden || Date.now() - lastFetch < MIN_GAP_MS) return;
  lastFetch = Date.now();
  try {
    const res = await fetch("/api/active");
    if (!res.ok) return;
    const { active } = (await res.json()) as { active: Record<string, number> };
    const now = Date.now();
    publish(new Map(Object.entries(active).map(([id, left]) => [id, now + left])));
  } catch {
    // Offline: keep what we have until it expires.
  }
}

/** Keeps the list fresh while the app is open and visible. Rendered once, in the root layout. */
export function ActiveNow() {
  const path = usePathname();
  useEffect(() => {
    void refresh();
  }, [path]);
  useEffect(() => {
    const timer = setInterval(refresh, POLL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useActiveNow = (playerId: string): boolean =>
  useSyncExternalStore(
    subscribe,
    () => until.has(playerId),
    () => false,
  );
