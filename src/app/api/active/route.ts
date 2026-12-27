import { getMe } from "@/server/auth";
import { getPresent } from "@/server/presence";

// Who is at the club now, polled by open apps. Logged-in players only: it says where people are.
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const me = await getMe();
  if (me?.status !== "active") return Response.json({ error: "not_logged_in" }, { status: 401, headers });
  try {
    return Response.json({ present: await getPresent() }, { headers });
  } catch (e) {
    console.error("active", e);
    return Response.json({ error: "unknown" }, { status: 500, headers });
  }
}
