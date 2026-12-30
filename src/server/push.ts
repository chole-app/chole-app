import "server-only";
import * as webpushNs from "web-push";
import { dictFor, type Dict, nameIn } from "@/lib/i18n";
import { db } from "./db";

// Web Push (PLAN.md §10). A no-op when VAPID keys aren't configured.

// web-push is CommonJS and loaded externally (next.config serverExternalPackages): no default export.
const webpush: typeof webpushNs =
  (webpushNs as unknown as { default?: typeof webpushNs }).default ?? webpushNs;

let configured: boolean | null = null;
function ready(): boolean {
  if (configured === null) {
    const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    configured = Boolean(pub && priv);
    if (configured) webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:admin@example.com", pub!, priv!);
  }
  return configured;
}

export interface PushMessage {
  title: string;
  body?: string;
  url: string;
  /**
   * Adds Confirm / View buttons to the notification (Android and desktop; iPhone shows none and a tap
   * opens `url`). Confirm calls /api/matches/[id]/confirm from the service worker.
   */
  confirm?: { matchId: string; confirmLabel: string; openLabel: string; doneTitle: string };
}

export type BuildMessage = (
  t: Dict,
  names: (p: { displayName: string; displayNameHe: string | null }) => string,
) => PushMessage;

/**
 * Sends to every device of each player; messages are built in the recipient's preferred language.
 * Returns the players reached on at least one device (notify() emails the rest).
 * `ttl`: seconds the push service keeps trying a device that is off (default a day).
 */
export async function pushTo(playerIds: string[], build: BuildMessage, ttl = 60 * 60 * 24): Promise<Set<string>> {
  const reached = new Set<string>();
  if (!ready() || playerIds.length === 0) return reached;
  const { data: players } = await db()
    .from("players")
    .select("id, preferred_lang")
    .in("id", playerIds)
    .eq("status", "active")
    .is("merged_into", null);
  const activeIds = (players ?? []).map((p) => p.id);
  if (activeIds.length === 0) return reached;
  const { data: subs } = await db()
    .from("push_subscriptions")
    .select("id, player_id, endpoint, p256dh, auth")
    .in("player_id", activeIds);
  if (!subs?.length) return reached;
  const langOf = new Map((players ?? []).map((p) => [p.id, p.preferred_lang === "en" ? "en" : "he"] as const));
  await Promise.all(
    subs.map(async (s) => {
      const lang = langOf.get(s.player_id) ?? "he";
      const msg = build(dictFor(lang), (p) => nameIn(p, lang));
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(msg),
          { TTL: ttl },
        );
        reached.add(s.player_id);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db().from("push_subscriptions").delete().eq("id", s.id);
        else console.warn("push failed", status);
      }
    }),
  );
  return reached;
}

export async function adminIds(): Promise<string[]> {
  const { data } = await db().from("players").select("id").eq("role", "admin").eq("status", "active");
  return (data ?? []).map((p) => p.id);
}

export async function playerNames(ids: string[]) {
  const { data } = await db().from("players").select("id, display_name, display_name_he").in("id", ids);
  return new Map(
    (data ?? []).map((p) => [p.id, { displayName: p.display_name as string, displayNameHe: p.display_name_he as string | null }]),
  );
}
