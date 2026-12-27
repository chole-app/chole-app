import "server-only";
import { type ActivityLogin, type RecentActivity, recentActivity } from "@/lib/recent-activity";
import { avatarOriginalPath, avatarOwnPath, avatarUrl, db } from "./db";
import { MATCH_COLUMNS, paginate, type PublicMatch, toPublicMatch } from "./queries";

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
  /** The full photo the avatar was cropped from, if kept (to change the crop). */
  originalUrl: string | null;
  createdAt: string;
  /** The last thing they did in the app; null if nothing yet. */
  recent: RecentActivity | null;
}

/** Login times by auth user id. The list still works without them, so a failure is only logged. */
async function loginTimes(): Promise<Map<string, ActivityLogin>> {
  const out = new Map<string, ActivityLogin>();
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await db().auth.admin.listUsers({ page, perPage });
    if (error) {
      console.error("listUsers", error.message);
      return out;
    }
    for (const u of data.users) out.set(u.id, { confirmedAt: u.email_confirmed_at ?? null, lastSignInAt: u.last_sign_in_at ?? null });
    if (data.users.length < perPage) return out;
  }
}

export async function adminPlayers(): Promise<AdminPlayer[]> {
  const [{ data, error }, logins, matches] = await Promise.all([
    db()
      .from("players")
      .select("id, display_name, display_name_he, email, phone, role, status, auth_user_id, preferred_lang, legacy_id, avatar_path, avatar_version, created_at")
      .is("merged_into", null)
      .order("display_name"),
    loginTimes(),
    // Matches entered in the app (imported ones aren't anyone's activity here).
    paginate("admin activity matches", (from, to) =>
      db()
        .from("matches")
        .select("player_a_id, player_b_id, submitted_by, created_at, confirm_source, confirmed_at")
        .not("submitted_by", "is", null)
        .order("id")
        .range(from, to),
    ),
  ]);
  if (error) throw new Error(error.message);
  const recent = recentActivity(
    data.map((r) => ({ id: r.id, authUserId: r.auth_user_id, createdAt: r.created_at })),
    logins,
    matches.map((m) => ({
      playerA: m.player_a_id,
      playerB: m.player_b_id,
      submittedBy: m.submitted_by,
      createdAt: m.created_at,
      confirmSource: m.confirm_source,
      confirmedAt: m.confirmed_at,
    })),
  );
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
    originalUrl: r.avatar_path === avatarOwnPath(r.id) ? avatarUrl(avatarOriginalPath(r.id), r.avatar_version) : null,
    createdAt: r.created_at,
    recent: recent[r.id] ?? null,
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
