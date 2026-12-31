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
  const { assertAdminMatchEditable, assertPlayersUnmerged, confirmManyAsOpponentFor, disputeAs, updatePending } = await import("@/server/match-confirm");
  const { getExternalResults, paginate, readClubRules } = await import("@/server/queries");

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

  it("keeps the full photo behind an avatar private, and deletes it with the avatar", async () => {
    const { commitAvatar, removePhotoFiles, signAvatarUploads, signOriginalPhoto } = await import("@/server/avatar");
    const id = await mkPlayer();
    const path = `players/${id}.webp`;
    const put = async (url: string, body: string) => {
      const res = await fetch(url, { method: "PUT", headers: { "content-type": "image/webp", "x-upsert": "true" }, body });
      expect(res.ok).toBe(true);
    };
    const urls = await signAvatarUploads(id, true);
    await put(urls.avatar, "cropped");
    await put(urls.original!, "full");
    try {
      await commitAvatar({ id, avatarPath: null, avatarVersion: 0 });
      const open = (bucket: string) => fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${path}`);
      expect((await open("avatars")).ok).toBe(true);
      expect((await open("avatar-originals")).ok).toBe(false);
      const link = await signOriginalPhoto({ id, avatarPath: path });
      expect(await (await fetch(link!)).text()).toBe("full");
      // No photo, or one inherited from a merged profile: nothing to hand out.
      expect(await signOriginalPhoto({ id, avatarPath: null })).toBeNull();
    } finally {
      await removePhotoFiles(path);
    }
    expect(await signOriginalPhoto({ id, avatarPath: path })).toBeNull();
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

  it("confirmManyAsOpponentFor confirms only eligible pending opponent-submitted matches", async () => {
    const c = await mkPlayer();
    const past = new Date(Date.now() - 60_000).toISOString();
    const future = new Date(Date.now() + 3_600_000).toISOString();
    const { data, error } = await db()
      .from("matches")
      .insert([
        // Eligible (submitted by a, awaiting b)
        { player_a_id: a, player_b_id: b, submitted_by: a, best_of: 5, sets_a: 3, sets_b: 0, status: "pending", played_on: "2026-12-01", auto_confirm_at: future },
        // Eligible (submitted by c, awaiting b; b is player_a here)
        { player_a_id: b, player_b_id: c, submitted_by: c, best_of: 3, sets_a: 2, sets_b: 1, status: "pending", played_on: "2026-12-01", auto_confirm_at: future },
        // Skip: self-submitted by b
        { player_a_id: b, player_b_id: a, submitted_by: b, best_of: 5, sets_a: 3, sets_b: 1, status: "pending", played_on: "2026-12-01", auto_confirm_at: future },
        // Skip: third-party match (a vs c)
        { player_a_id: a, player_b_id: c, submitted_by: a, best_of: 5, sets_a: 3, sets_b: 2, status: "pending", played_on: "2026-12-01", auto_confirm_at: future },
        // Skip: overdue
        { player_a_id: a, player_b_id: b, submitted_by: a, best_of: 5, sets_a: 3, sets_b: 0, status: "pending", played_on: "2026-12-01", auto_confirm_at: past },
        // Skip: already confirmed
        { player_a_id: a, player_b_id: b, submitted_by: a, best_of: 5, sets_a: 3, sets_b: 0, status: "confirmed", confirm_source: "opponent", played_on: "2026-12-01", auto_confirm_at: future },
      ])
      .select("id");
    if (error) throw error;
    const ids = data!.map((m) => m.id as string);
    const res = await confirmManyAsOpponentFor(b, [ids[0], ids[0], "not-a-uuid", ...ids.slice(1)]);
    expect(res.confirmed).toBe(2);
    expect(res.matches).toEqual(
      expect.arrayContaining([
        { id: ids[0], opponentId: a, won: false },
        { id: ids[1], opponentId: c, won: true },
      ]),
    );
    const { data: rows } = await db().from("matches").select("id, status, confirm_source").in("id", ids);
    const byId = new Map((rows ?? []).map((r) => [r.id, r]));
    expect(byId.get(ids[0])).toMatchObject({ status: "confirmed", confirm_source: "opponent" });
    expect(byId.get(ids[1])).toMatchObject({ status: "confirmed", confirm_source: "opponent" });
    expect(byId.get(ids[2])?.status).toBe("pending");
    expect(byId.get(ids[3])?.status).toBe("pending");
    expect(byId.get(ids[4])?.status).toBe("pending");
    expect(byId.get(ids[5])?.status).toBe("confirmed");
  });

  it("readClubRules reads confirm hours and DB constraints enforce 1..168", async () => {
    const { data: original, error: readErr } = await db()
      .from("club_settings")
      .select("confirm_hours_loser, confirm_hours_winner")
      .eq("id", true)
      .single();
    if (readErr) throw readErr;

    try {
      const initial = await readClubRules();
      expect(initial.confirmHoursLoser).toBe(4);
      expect(initial.confirmHoursWinner).toBe(2);

      const { error: updErr } = await db()
        .from("club_settings")
        .update({ confirm_hours_loser: 6, confirm_hours_winner: 3 })
        .eq("id", true);
      if (updErr) throw updErr;

      const updated = await readClubRules();
      expect(updated.confirmHoursLoser).toBe(6);
      expect(updated.confirmHoursWinner).toBe(3);

      for (const bad of [
        { confirm_hours_loser: 0 },
        { confirm_hours_loser: 169 },
        { confirm_hours_winner: 0 },
        { confirm_hours_winner: 169 },
      ]) {
        const { error } = await db().from("club_settings").update(bad).eq("id", true);
        expect(error).not.toBeNull();
      }
    } finally {
      await db()
        .from("club_settings")
        .update({
          confirm_hours_loser: original.confirm_hours_loser,
          confirm_hours_winner: original.confirm_hours_winner,
        })
        .eq("id", true);
    }
  });

  it("disputeAs: opponent only while pending, either player for the dispute hours after, and only once", async () => {
    const cols = "id, status, confirm_source, auto_confirm_at, confirmed_at, disputed_at";
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const mk = async (patch: Record<string, unknown>) => {
      const { data, error } = await db()
        .from("matches")
        .insert({ player_a_id: a, player_b_id: b, submitted_by: a, best_of: 5, sets_a: 3, sets_b: 0, played_on: "2026-12-01", ...patch })
        .select(cols)
        .single();
      if (error) throw error;
      return data;
    };
    const waiting = await mk({ status: "pending", auto_confirm_at: ago(-1) });
    await expect(disputeAs(waiting, true, null, 48)).rejects.toMatchObject({ code: "not_allowed" });
    await expect(disputeAs(waiting, false, null, 0)).resolves.toEqual({ counted: false });

    const recent = await mk({ status: "confirmed", confirm_source: "opponent", confirmed_at: ago(47) });
    await expect(disputeAs(recent, true, "typo", 0)).rejects.toMatchObject({ code: "dispute_closed" });
    await expect(disputeAs(recent, true, "typo", 48)).resolves.toEqual({ counted: true });
    const { data: after } = await db().from("matches").select(`${cols}, dispute_reason`).eq("id", recent.id).single();
    expect(after).toMatchObject({ status: "disputed", dispute_reason: "typo" });
    expect(after!.disputed_at).not.toBeNull();
    // A stale read of the same match can't dispute it again, nor can a fresh one after an admin confirmed it.
    await expect(disputeAs(recent, false, null, 48)).rejects.toMatchObject({ code: "already_updated" });
    const { data: resolved } = await db()
      .from("matches")
      .update({ status: "confirmed", confirm_source: "admin", confirmed_at: ago(0) })
      .eq("id", recent.id)
      .select(cols)
      .single();
    await expect(disputeAs(resolved!, false, null, 48)).rejects.toMatchObject({ code: "dispute_closed" });

    const old = await mk({ status: "confirmed", confirm_source: "opponent", confirmed_at: ago(49) });
    await expect(disputeAs(old, false, null, 48)).rejects.toMatchObject({ code: "dispute_closed" });
    const overdue = await mk({ status: "pending", auto_confirm_at: ago(1) });
    await expect(disputeAs(overdue, true, null, 48)).resolves.toEqual({ counted: true });
  });

  it("dispute_hours defaults to 48 and must be 0..168", async () => {
    expect((await readClubRules()).disputeHours).toBe(48);
    for (const bad of [-1, 169]) {
      const { error } = await db().from("club_settings").update({ dispute_hours: bad }).eq("id", true);
      expect(error).not.toBeNull();
    }
  });
});
