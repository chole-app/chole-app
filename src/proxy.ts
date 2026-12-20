import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

// 1. Locale: English pages use /en/... (internal English links carry /en via AppLink, and LocaleUrl
//    syncs the address bar after server redirects), Hebrew pages have no prefix. So a link copied from
//    the browser carries its language, and link previews (WhatsApp etc., which send no cookie) come out
//    in it. Unprefixed requests use the `lang` cookie to pick the hidden /[lang] root segment via rewrite.
// 2. Auth: refreshes the Supabase session cookie (Server Components can't write cookies).

const LOCALES = new Set(["he", "en"]);
const YEAR = 60 * 60 * 24 * 365;

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const first = pathname.split("/")[1];

  // /en/... or /he/...: render that language and remember it; otherwise use the cookie.
  const prefixed = LOCALES.has(first) ? first : null;
  const cookieLang = request.cookies.get("lang")?.value;
  const lang = prefixed ?? (cookieLang && LOCALES.has(cookieLang) ? cookieLang : "he");
  const target = request.nextUrl.clone();
  if (!prefixed) target.pathname = `/${lang}${pathname === "/" ? "" : pathname}`;
  target.search = search;

  let response = NextResponse.rewrite(target);
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.rewrite(target, { request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
          for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
        },
      },
    },
  );
  // Only refreshes when there is a session cookie; getClaims verifies the JWT.
  if (request.cookies.getAll().some((c) => c.name.startsWith("sb-"))) await supabase.auth.getClaims();
  if (prefixed && prefixed !== cookieLang) response.cookies.set("lang", prefixed, { path: "/", maxAge: YEAR, sameSite: "lax" });
  return response;
}

export const config = {
  matcher: [
    // Everything except API routes, Next internals and files with an extension (icons, sw.js, manifest).
    "/((?!api|_next/static|_next/image|.*\\.[a-zA-Z0-9]+$).*)",
  ],
};
