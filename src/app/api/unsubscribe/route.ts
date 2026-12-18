import { unsubscribeEmail } from "@/server/actions/unsubscribe";

// One-click unsubscribe (RFC 8058): mail apps POST to the List-Unsubscribe URL in each email's headers.
export async function POST(request: Request) {
  const url = new URL(request.url);
  const { ok } = await unsubscribeEmail(url.searchParams.get("p") ?? "", url.searchParams.get("t") ?? "", url.searchParams.get("k") ?? undefined);
  return new Response(null, { status: ok ? 200 : 400 });
}
