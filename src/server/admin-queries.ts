import "server-only";
import { avatarUrl, db } from "./db";
import { MATCH_COLUMNS, type PublicMatch, toPublicMatch } from "./queries";

// Admin-only reads (callers must have passed requireAdminPage). These include private fields.

export interface AdminPlayer {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  email: string | null;
  phone: string | null;
  role: "player" | "admin";
  status: "active" | "deactivated";
  registered: boolean;
  preferredLang: "he" | "en";
  legacyId: string | null;
  avatarUrl: string | null;
  createdAt: string;
}

export async function adminPlayers(): Promise<AdminPlayer[]> {
  const { data, error } = await db()
    .from("players")
    .select("id, display_name, display_name_he, email, phone, role, status, auth_user_id, preferred_lang, legacy_id, avatar_path, avatar_version, created_at")
    .is("merged_into", null)
    .order("display_name");
  if (error) throw new Error(error.message);
  return data.map((r) => ({
    id: r.id,
    displayName: r.display_name,
    displayNameHe: r.display_name_he,
    email: r.email,
    phone: r.phone,
    role: r.role,
    status: r.status,
    registered: r.auth_user_id !== null,
    preferredLang: r.preferred_lang,
    legacyId: r.legacy_id,
    avatarUrl: avatarUrl(r.avatar_path, r.avatar_version),
    createdAt: r.created_at,
  }));
}

/** Numbers for the admin tabs: players (not merged away) and matches waiting on someone. */
export async function adminCounts(): Promise<{ players: number; disputed: number; pending: number }> {
  const head = { count: "exact" as const, head: true };
  const [players, disputed, pending] = await Promise.all([
    db().from("players").select("id", head).is("merged_into", null),
    db().from("matches").select("id", head).eq("status", "disputed"),
    db().from("matches").select("id", head).eq("status", "pending"),
  ]);
  return { players: players.count ?? 0, disputed: disputed.count ?? 0, pending: pending.count ?? 0 };
}

export async function adminQueues(): Promise<{ disputed: (PublicMatch & { disputeReason: string | null })[]; pending: PublicMatch[] }> {
  const { data, error } = await db()
    .from("matches")
    .select(`${MATCH_COLUMNS}, dispute_reason`)
    .in("status", ["disputed", "pending"])
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = data.map((r) => ({ ...toPublicMatch(r), disputeReason: r.dispute_reason as string | null }));
  return { disputed: rows.filter((m) => m.status === "disputed"), pending: rows.filter((m) => m.status === "pending") };
}

export async function recentAllMatches(limit = 100): Promise<PublicMatch[]> {
  const { data, error } = await db()
    .from("matches")
    .select(MATCH_COLUMNS)
    .order("played_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data.map(toPublicMatch);
}

export interface AuditRow {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string | null;
  createdAt: string;
}

export async function auditLog(limit = 200): Promise<AuditRow[]> {
  const { data, error } = await db()
    .from("admin_actions")
    .select("id, actor_player_id, action, target_type, target_id, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return data.map((r) => ({
    id: r.id,
    actorId: r.actor_player_id,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    createdAt: r.created_at,
  }));
}
