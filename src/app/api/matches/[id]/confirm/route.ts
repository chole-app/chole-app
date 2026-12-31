import { revalidateTag } from "next/cache";
import { dictFor } from "@/lib/i18n";
import { localizedPath } from "@/lib/site";
import { ActionError, type Me } from "@/server/auth";
import { confirmAsOpponent } from "@/server/match-confirm";
import { countAwaitingMe } from "@/server/queries";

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
  let me: Me;
  try {
    ({ me } = await confirmAsOpponent(id));
  } catch (e) {
    if (e instanceof ActionError) {
      const status = e.code === "not_logged_in" || e.code === "needs_profile" ? 401 : e.code === "not_found" ? 404 : 409;
      return Response.json({ error: e.code }, { status });
    }
    console.error(e);
    return Response.json({ error: "unknown" }, { status: 500 });
  }
  revalidateTag("ratings", { expire: 0 });
  const remaining = await countAwaitingMe(me.id);
  const t = dictFor(me.preferredLang);
  return Response.json({
    ok: true,
    remaining,
    remainingBody: remaining > 0 ? t.push.morePendingBody(remaining) : undefined,
    queueUrl: localizedPath(me.preferredLang, "/matches"),
  });
}
