import { revalidateTag } from "next/cache";
import { ActionError } from "@/server/auth";
import { confirmAsOpponent } from "@/server/match-confirm";

// The Confirm button on a "match logged against you" notification: public/sw.js POSTs here with the
// player's session cookie. Same checks as the confirmMatch Server Action.
export async function POST(request: Request, ctx: RouteContext<"/api/matches/[id]/confirm">) {
  // Only the site itself (the service worker) may call this: refuse cross-site requests.
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const sameOrigin = site ? site === "same-origin" : !!origin && !!host && new URL(origin).host === host;
  if (!sameOrigin) return Response.json({ error: "forbidden" }, { status: 403 });

  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  try {
    await confirmAsOpponent(id);
  } catch (e) {
    if (e instanceof ActionError) {
      const status = e.code === "not_logged_in" || e.code === "needs_profile" ? 401 : e.code === "not_found" ? 404 : 409;
      return Response.json({ error: e.code }, { status });
    }
    console.error(e);
    return Response.json({ error: "unknown" }, { status: 500 });
  }
  revalidateTag("ratings", { expire: 0 });
  return Response.json({ ok: true });
}
