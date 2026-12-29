import "server-only";
import type { Me } from "./auth";
import { db } from "./db";

/** One row in the admin audit log. A failure is logged, never thrown (PLAN.md §4: two writes are accepted). */
export async function audit(
  actor: Me,
  action: string,
  targetType: "match" | "player" | "system",
  targetId: string | null,
  before: unknown,
  after: unknown,
) {
  const { error } = await db()
    .from("admin_actions")
    .insert({ actor_player_id: actor.id, action, target_type: targetType, target_id: targetId, before, after });
  if (error) console.error("audit", error.message);
}
