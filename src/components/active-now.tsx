"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import type { PresentPlayer } from "@/lib/active-now";

// Who is at the club now, shared by every PlayerAvatar, the bar on the ladder and the strip on Today.
// Kept outside React so pages stay cacheable and only what changes re-renders.

const POLL_MS = 60_000;
/** Moving between pages refreshes too, but not more often than this. */
const MIN_GAP_MS = 15_000;

/** null: not loaded yet. */
let present: PresentPlayer[] | null = null;
let ids = new Set<string>();
/** When each player drops off, by this device's clock. */
let ends = new Map<string, number>();
const listeners = new Set<() => void>();
let expiry: ReturnType<typeof setTimeout> | undefined;
let lastFetch = -Infinity;
/** Counts updates, so a slow poll can't overwrite a newer answer (someone just tapped "I'm here"). */
let version = 0;

function show(next: PresentPlayer[] | null) {
  version++;
  present = next;
  ids = new Set(next?.map((p) => p.id));
  listeners.forEach((l) => l());
  clearTimeout(expiry);
  if (!next?.length) return;
  // Remove players on time, even without a connection.
  expiry = setTimeout(
    () => {
      const now = Date.now();
      show(present?.filter((p) => (ends.get(p.id) ?? 0) > now) ?? null);
    },
    Math.max(0, Math.min(...next.map((p) => ends.get(p.id) ?? 0)) - Date.now()) + 50,
  );
}

/** A fresh list from the server. */
export function setPresent(next: PresentPlayer[]) {
  const now = Date.now();
  ends = new Map(next.map((p) => [p.id, now + p.left]));
  show(next);
}

async function refresh(force = false) {
  if (document.hidden || (!force && Date.now() - lastFetch < MIN_GAP_MS)) return;
  lastFetch = Date.now();
  const asked = version;
  try {
    const res = await fetch("/api/active");
    if (!res.ok) return;
    const body = (await res.json()) as { present: PresentPlayer[] };
    if (version === asked) setPresent(body.present);
  } catch {
    // Offline: keep what we have until it expires.
  }
}

/** Keeps the list fresh while the app is open and visible. `viewer`: the logged-in player, or nobody. */
export function ActiveNow({ viewer }: { viewer: string | null }) {
  const path = usePathname();
  const lastPath = useRef(path);
  useEffect(() => {
    if (lastPath.current === path) return;
    lastPath.current = path;
    if (viewer) void refresh();
  }, [path, viewer]);
  useEffect(() => {
    if (!viewer) return;
    const poll = () => void refresh();
    void refresh(true);
    const timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      show(null); // logged out, or someone else logged in
    };
  }, [viewer]);
  return null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Everyone at the club; `initial` (from the page) until the first answer. */
export const usePresent = (initial: PresentPlayer[]): PresentPlayer[] =>
  useSyncExternalStore(
    subscribe,
    () => present,
    () => null,
  ) ?? initial;

export const useActiveNow = (playerId: string): boolean =>
  useSyncExternalStore(
    subscribe,
    () => ids.has(playerId),
    () => false,
  );
