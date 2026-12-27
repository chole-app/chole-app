import { connection } from "next/server";
import { ACTIVE_MS, activePlayers } from "@/lib/active-now";
import { db } from "@/server/db";

// Players with a match logged in the last hour, pending or confirmed (the green line around their photo). Public:
// the same matches are on the public Today page. Shared cache for a few seconds, since every open app polls it.
export async function GET() {
  await connection();
  const now = Date.now();
  const { data, error } = await db()
    .from("matches")
    .select("player_a_id, player_b_id, created_at, played_on")
    .in("status", ["pending", "confirmed"])
    .gte("created_at", new Date(now - ACTIVE_MS).toISOString());
  if (error) {
    console.error("active", error.message);
    return Response.json({ error: "unknown" }, { status: 500 });
  }
  const active = activePlayers(
    (data ?? []).map((m) => ({ a: m.player_a_id, b: m.player_b_id, createdAt: m.created_at, playedOn: m.played_on })),
    now,
  );
  return Response.json({ active }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=15" } });
}
