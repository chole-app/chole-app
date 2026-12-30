"use client";

import { unstable_isUnrecognizedActionError } from "next/navigation";
import type { ActionResult } from "@/server/auth";

const RELOAD_KEY = "chole:action-reload";
export const RELOAD_COOLDOWN_MS = 10_000;

export interface ReloadOptions {
  now?: number;
  storage?: Pick<Storage, "getItem" | "setItem">;
  reload?: () => void;
}

/** Reloads the page when a Server Action fails with UnrecognizedActionError (deployment skew), with a cooldown guard. */
export function reloadIfStaleAction(error: unknown, opts?: ReloadOptions): boolean {
  if (!unstable_isUnrecognizedActionError(error)) return false;
  if (!opts?.reload && typeof window === "undefined") return false;
  const now = opts?.now ?? Date.now();
  const storage = opts?.storage ?? (typeof sessionStorage !== "undefined" ? sessionStorage : undefined);
  try {
    const last = Number(storage?.getItem(RELOAD_KEY) ?? 0);
    if (Number.isFinite(last) && last > 0 && now - last < RELOAD_COOLDOWN_MS) return false;
    storage?.setItem(RELOAD_KEY, String(now));
  } catch {
    // Blocked storage (e.g. private browsing): still reload once.
  }
  (opts?.reload ?? (() => window.location.reload()))();
  return true;
}

/** True for Next.js control-flow errors (redirect, notFound), which must never be swallowed. */
export function isNextControlFlowError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "digest" in error);
}

/**
 * Runs a Server Action from client code. Rethrows Next.js control-flow errors, reloads on
 * deployment-skew UnrecognizedActionError (returning null so callers bail out quietly), and maps
 * other unexpected rejections to `{ ok: false, error: "unknown" }`.
 */
export async function runAction<T>(
  fn: () => Promise<ActionResult<T>>,
  opts?: ReloadOptions,
): Promise<ActionResult<T> | null> {
  try {
    return await fn();
  } catch (err) {
    if (isNextControlFlowError(err)) throw err;
    if (reloadIfStaleAction(err, opts)) return null;
    console.error(err);
    return { ok: false, error: "unknown" };
  }
}
