import { stripLocale } from "./site";

/**
 * `?next=` is accepted only if it's a same-site path: starts with a single "/", no "//", no "\",
 * no scheme and no control characters. Anything else falls back to "/" (PLAN.md §7).
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || typeof raw !== "string") return "/";
  let s: string;
  try {
    s = decodeURIComponent(raw);
  } catch {
    return "/";
  }
  if (!s.startsWith("/") || s.startsWith("//")) return "/";
  if (s.includes("\\") || /[\u0000-\u001f\u007f]/.test(s)) return "/";
  if (/^\/[a-z][a-z0-9+.-]*:/i.test(s)) return "/";
  // Don't bounce back into the auth flow (including localized /en/login or /he/login).
  const clean = stripLocale(s);
  if (clean === "/login" || clean.startsWith("/login?")) return "/";
  return s;
}
