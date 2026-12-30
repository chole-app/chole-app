import { sendClubNightReminder } from "@/server/club-night";

// Two Monday runs (vercel.json, UTC); sendClubNightReminder checks the club's own clock and sends once.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await sendClubNightReminder();
  console.info("club night reminder", result);
  return Response.json(result);
}
