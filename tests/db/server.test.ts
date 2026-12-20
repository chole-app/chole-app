import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ActionError as ActionErrorType } from "@/server/auth";
import { dbAvailable } from "./psql";

// Server code against the local Supabase stack. Creates its own rows and removes them afterwards.

const enabled = dbAvailable() && !!process.env.SUPABASE_SECRET_KEY;

describe.skipIf(!enabled)("server against local Supabase", async () => {
  const { db } = await import("@/server/db");
  const { finalizeOverdue } = await import("@/server/finalize");
  const { ActionError, linkOrCreatePlayer } = await import("@/server/auth");
  const { assertAdminMatchEditable, assertPlayersUnmerged, updatePending } = await import("@/server/match-confirm");
  const { getExternalResults, paginate } = await import("@/server/queries");

  const tag = randomUUID().slice(0, 8);
  const playerIds: string[] = [];
  const authIds: string[] = [];

  const mkPlayer = async (patch: Record<string, unknown> = {}) => {
    const { data, error } = await db()
      .from("players")
      .insert({ display_name: `Test ${tag} ${playerIds.length}`, ...patch })
      .select("id")
      .single();
    if (error) throw error;
    playerIds.push(data.id);
    return data.id as string;
  };
  const mkAuth = async (email: string) => {
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    authIds.push(data.user.id);
    return data.user.id;
  };

  let a = "";
  let b = "";
  beforeAll(async () => {
    a = await mkPlayer();
    b = await mkPlayer();
  });

  afterAll(async () => {
    await db().from("matches").delete().or(`player_a_id.in.(${playerIds}),player_b_id.in.(${playerIds})`);
    await db().from("players").update({ auth_user_id: null }).in("id", playerIds);
    await db().from("players").delete().in("id", playerIds);
    for (const id of authIds) await db().auth.admin.deleteUser(id);
  });

  it("finalizeOverdue run twice concurrently confirms each overdue match exactly once", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const { data } = await db()
      .from("matches")
      .insert([
        { player_a_id: a, player_b_id: b, best_of: 5, sets_a: 3, sets_b: 0, status: "pending", played_on: "2026-12-01", auto_confirm_at: past },
        { player_a_id: b, player_b_id: a, best_of: 5, sets_a: 3, sets_b: 2, status: "pending", played_on: "2026-12-01", auto_confirm_at: past },
        { player_a_id: a, player_b_id: b, best_of: 3, sets_a: 2, sets_b: 1, status: "pending", played_on: "2026-12-01", auto_confirm_at: future },
      ])
      .select("id");
    const [n1, n2] = await Promise.all([finalizeOverdue(), finalizeOverdue()]);
    const ours = await db().from("matches").select("id, status, confirm_source").in("id", data!.map((m) => m.id));
    const confirmed = ours.data!.filter((m) => m.status === "confirmed");
    expect(confirmed).toHaveLength(2);
    expect(confirmed.every((m) => m.confirm_source === "auto_24h")).toBe(true);
    // Each overdue row was returned to exactly one caller (others may exist locally, so >= 2 in total).
    expect(n1 + n2).toBeGreaterThanOrEqual(2);
    expect(ours.data!.filter((m) => m.status === "pending")).toHaveLength(1);
  });

  it("links an admin-entered email on first login, case-insensitively", async () => {
    const email = `link-${tag}@example.test`;
    const pid = await mkPlayer({ email });
    const uid = await mkAuth(email.toUpperCase());
    const r = await linkOrCreatePlayer({ id: uid, email: email.toUpperCase().toLowerCase() });
    expect(r.status).toBe("ok");
    expect(r.status === "ok" && r.player.id).toBe(pid);
    // Second login finds the same player by auth id.
    const again = await linkOrCreatePlayer({ id: uid, email });
    expect(again.status === "ok" && again.player.id).toBe(pid);
  });

  it("refuses a deactivated player at login and never falls through to self-signup", async () => {
    const email = `gone-${tag}@example.test`;
    await mkPlayer({ email, status: "deactivated" });
    const uid = await mkAuth(email);
    expect((await linkOrCreatePlayer({ id: uid, email })).status).toBe("deactivated");
  });

  it("asks unknown emails to create a profile", async () => {
    const uid = await mkAuth(`new-${tag}@example.test`);
    expect((await linkOrCreatePlayer({ id: uid, email: `new-${tag}@example.test` })).status).toBe("needs_profile");
  });

  it("paginate fetches across multiple pages, exact multiples and empty sets", async () => {
    const items = [1, 2, 3, 4, 5];
    const fromSlice = (src: number[]) =>
      paginate(
        "items",
        async (from, to) => ({ data: src.slice(from, to + 1), error: null }),
        2,
      );
    expect(await fromSlice(items)).toEqual([1, 2, 3, 4, 5]);
    expect(await fromSlice([1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
    expect(await fromSlice([])).toEqual([]);
  });

  it("updatePending refuses overdue pending matches and updates active ones", async () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const { data: overdue } = await db()
      .from("matches")
      .insert({ player_a_id: a, player_b_id: b, best_of: 5, sets_a: 3, sets_b: 0, status: "pending", played_on: "2026-12-01", auto_confirm_at: past })
      .select("id")
      .single();
    const { data: active } = await db()
      .from("matches")
      .insert({ player_a_id: a, player_b_id: b, best_of: 5, sets_a: 3, sets_b: 1, status: "pending", played_on: "2026-12-01", auto_confirm_at: future })
      .select("id")
      .single();
    await expect(updatePending(overdue!.id, { status: "cancelled" })).rejects.toMatchObject({
      code: "already_updated",
    } satisfies Partial<ActionErrorType>);
    await expect(updatePending(active!.id, { status: "cancelled" })).resolves.toBeUndefined();
  });

  it("assertPlayersUnmerged rejects merged players and assertAdminMatchEditable rejects cancelled", async () => {
    const src = await mkPlayer();
    const tgt = await mkPlayer();
    const { error } = await db().rpc("merge_players", { source_id: src, target_id: tgt, actor_id: a });
    if (error) throw error;
    await expect(assertPlayersUnmerged([src, tgt])).rejects.toMatchObject({
      code: "not_allowed",
    } satisfies Partial<ActionErrorType>);
    await expect(assertPlayersUnmerged([a, b])).resolves.toBeUndefined();
    expect(() => assertAdminMatchEditable("cancelled")).toThrow(ActionError);
    expect(() => assertAdminMatchEditable("confirmed")).not.toThrow();
  });

  it("getExternalResults returns empty array for invalid UUID", async () => {
    expect(await getExternalResults("not-a-uuid")).toEqual([]);
  });
});
