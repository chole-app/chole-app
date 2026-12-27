import { revalidateTag } from "next/cache";
import { finalizeOverdue } from "@/server/finalize";
import { deleteOldCheckIns } from "@/server/presence";
import { warnInactive } from "@/server/inactivity";

// Daily Vercel cron (vercel.json): auto-confirms, inactivity warnings. Also keeps the free Supabase project from pausing.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const finalized = await finalizeOverdue();
  if (finalized > 0) revalidateTag("ratings", { expire: 0 });
  await deleteOldCheckIns();
  const inactivityWarnings = await warnInactive();
  return Response.json({ finalized, inactivityWarnings });
}
