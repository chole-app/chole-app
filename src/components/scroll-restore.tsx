"use client";

import { useEffect } from "react";

// On reload, put the page back at the scroll position it had. The browser's own restoration runs
// before streamed (Suspense) content arrives, when the page is still too short, so this keeps
// trying until the page is tall enough, for up to 5 s, and stops as soon as the user scrolls.
// Positions are kept per path in sessionStorage; filters and open sections are in the URL.

const KEY = "scroll:";
const MAX_WAIT_MS = 5000;
const USER_INPUT = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

export function ScrollRestore() {
  useEffect(() => {
    const key = () => KEY + window.location.pathname;
    const write = () => {
      try {
        sessionStorage.setItem(key(), String(Math.round(window.scrollY)));
      } catch {}
    };
    // Timers rather than animation frames: frames don't run in a background or hidden page.
    let pendingSave: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      pendingSave ??= setTimeout(() => ((pendingSave = undefined), write()), 100);
    };
    const startSaving = () => {
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pagehide", write);
    };

    let retry: ReturnType<typeof setTimeout> | undefined;
    let onInput = () => {};
    const stopRestoring = () => {
      clearTimeout(retry);
      for (const ev of USER_INPUT) window.removeEventListener(ev, onInput);
    };

    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    let saved = 0;
    try {
      saved = Number(sessionStorage.getItem(key()) ?? 0) || 0;
    } catch {}

    if (nav?.type === "reload" && saved > 0) {
      const start = performance.now();
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        stopRestoring();
        startSaving();
      };
      onInput = done;
      const tick = () => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        window.scrollTo(0, Math.min(saved, Math.max(0, max)));
        if (max >= saved || performance.now() - start > MAX_WAIT_MS) return done();
        retry = setTimeout(tick, 50);
      };
      for (const ev of USER_INPUT) window.addEventListener(ev, onInput, { passive: true });
      tick();
    } else {
      startSaving();
    }

    return () => {
      stopRestoring();
      clearTimeout(pendingSave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", write);
    };
  }, []);
  return null;
}
