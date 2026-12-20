"use client";

// View state that should survive a reload (filters, open sections, the log draft) lives in the URL.
// Read once from the URL on mount, written back with history.replaceState: Next.js syncs it with
// the router, and a reload, a shared link or the PWA reopening lands on the same view.

import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

/** Set (or, for null / "", remove) query params on the current URL without a navigation or history entry. */
export function writeUrlParams(patch: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  const next = url.pathname + url.search + url.hash;
  if (next !== window.location.pathname + window.location.search + window.location.hash) {
    window.history.replaceState(null, "", next);
  }
}

/** A string kept in the `key` query param. Local state stays the source of truth while typing. */
export function useUrlString(key: string): [string, (v: string) => void] {
  const sp = useSearchParams();
  const param = sp.get(key) ?? "";
  const [value, setValue] = useState(param);
  const [prevParam, setPrevParam] = useState(param);
  if (param !== prevParam) {
    setPrevParam(param);
    const live = typeof window !== "undefined" ? (new URLSearchParams(window.location.search).get(key) ?? "") : param;
    if (param === live && param !== value) setValue(param);
  }
  const set = useCallback(
    (v: string) => {
      setValue(v);
      writeUrlParams({ [key]: v || null });
    },
    [key],
  );
  return [value, set];
}
