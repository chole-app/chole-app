const HOUR_MS = 60 * 60 * 1000;

export interface DisputeState {
  status: string;
  confirmSource: string | null;
  autoConfirmAt: string | null;
  confirmedAt: string | null;
  disputedAt: string | null;
}

/**
 * Until when a player can dispute a match that already counts, or null if they can't (any more).
 * An auto-confirmed match counts from auto_confirm_at, even if the row was only finalized later.
 * One dispute per match: after an admin resolves it, the result is final.
 */
export function disputeDeadline(m: DisputeState, hours: number, now: Date): string | null {
  if (hours <= 0 || m.disputedAt) return null;
  const auto = m.status === "pending" || (m.status === "confirmed" && m.confirmSource === "auto_24h");
  if (!auto && m.status !== "confirmed") return null;
  const from = (auto ? m.autoConfirmAt : null) ?? m.confirmedAt;
  if (!from) return null;
  const start = new Date(from).getTime();
  if (m.status === "pending" && start > now.getTime()) return null; // still waiting for the opponent
  const end = start + hours * HOUR_MS;
  return end > now.getTime() ? new Date(end).toISOString() : null;
}
