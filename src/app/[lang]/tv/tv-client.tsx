"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-renders on the server every 30 s (never queries the DB from the client) and keeps the screen awake. */
export function TvRuntime() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 30_000);
    let lock: { release: () => Promise<void> } | null = null;
    const acquire = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === "visible") lock = await wl.request("screen");
      } catch {
        // Not supported or denied: the TV's own settings must keep it on.
      }
    };
    // The browser drops the lock whenever the page is hidden; take it again when visible.
    const onVis = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      void lock?.release();
    };
  }, [router]);
  return null;
}
