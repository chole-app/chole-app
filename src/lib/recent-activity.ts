// The last thing each player did in the app, for sorting the admin player list.

export type ActivityKind = "signup" | "first_login" | "login" | "logged" | "confirmed";
export interface RecentActivity {
  kind: ActivityKind;
  /** ISO time. */
  at: string;
}

export interface ActivityLogin {
  /** When the login's first code was accepted. */
  confirmedAt: string | null;
  lastSignInAt: string | null;
}
export interface ActivityMatch {
  playerA: string;
  playerB: string;
  submittedBy: string | null;
  createdAt: string;
  confirmSource: string | null;
  confirmedAt: string | null;
}

/** The first login also sets "last sign in", moments apart: only a later one is a login of its own. */
const SAME_LOGIN_MS = 60_000;

/**
 * Latest activity per player id; players who never did anything are left out. Only what the player did
 * counts: a match someone else logged against them doesn't, until they confirm it.
 */
export function recentActivity(
  players: readonly { id: string; authUserId: string | null; createdAt: string }[],
  logins: ReadonlyMap<string, ActivityLogin>,
  matches: readonly ActivityMatch[],
): Record<string, RecentActivity> {
  const out: Record<string, RecentActivity> = {};
  const ms = (iso: string) => new Date(iso).getTime();
  const add = (id: string, kind: ActivityKind, at: string) => {
    if (!out[id] || ms(at) > ms(out[id].at)) out[id] = { kind, at };
  };

  for (const p of players) {
    const login = p.authUserId ? logins.get(p.authUserId) : undefined;
    if (!login?.confirmedAt) continue;
    // A profile made after the login is a sign-up; an older one was imported or added by an admin.
    if (ms(p.createdAt) >= ms(login.confirmedAt)) add(p.id, "signup", p.createdAt);
    else add(p.id, "first_login", login.confirmedAt);
    if (login.lastSignInAt && ms(login.lastSignInAt) - ms(login.confirmedAt) > SAME_LOGIN_MS) add(p.id, "login", login.lastSignInAt);
  }
  for (const m of matches) {
    if (!m.submittedBy) continue;
    add(m.submittedBy, "logged", m.createdAt);
    if (m.confirmSource === "opponent" && m.confirmedAt) add(m.submittedBy === m.playerA ? m.playerB : m.playerA, "confirmed", m.confirmedAt);
  }
  return out;
}
