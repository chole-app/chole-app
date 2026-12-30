import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { dbAvailable } from "./psql";

// The reminder against the local Supabase stack, with sending replaced so nobody gets anything.
const notify = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/server/email", () => ({ notify }));

const enabled = dbAvailable() && !!process.env.SUPABASE_SECRET_KEY;
const MONDAY = "2027-01-04";
const now = new Date(`${MONDAY}T09:20:00Z`);

describe.skipIf(!enabled)("CholeX night reminder", async () => {
  const { db } = await import("@/server/db");
  const { reminderAudience, sendClubNightReminder } = await import("@/server/club-night");
  const ids: string[] = [];
  const authIds: string[] = [];
  let before: Record<string, unknown> = {};

  const mkPlayer = async (patch: Record<string, unknown>, login = true) => {
    let auth: string | null = null;
    if (login) {
      const { data, error } = await db().auth.admin.createUser({ email: `night-${randomUUID()}@example.test`, email_confirm: true });
      if (error) throw error;
      auth = data.user.id;
      authIds.push(auth);
    }
    const { data, error } = await db().from("players").insert({ display_name: "Night test", auth_user_id: auth, ...patch }).select("id").single();
    if (error) throw error;
    ids.push(data.id);
    return data.id as string;
  };

  beforeAll(async () => {
    before = (await db().from("club_night").select("enabled, start_time, last_sent_on").single()).data!;
  });
  beforeEach(async () => {
    notify.mockClear();
    await db().from("club_night").update({ enabled: true, start_time: "18:30", last_sent_on: null }).eq("id", true);
    await db().from("club_night_skips").delete().eq("day", MONDAY);
  });
  afterAll(async () => {
    await db().from("club_night").update(before).eq("id", true);
    await db().from("club_night_skips").delete().eq("day", MONDAY);
    await db().from("players").update({ auth_user_id: null }).in("id", ids);
    await db().from("players").delete().in("id", ids);
    for (const id of authIds) await db().auth.admin.deleteUser(id);
  });

  it("goes to active players who have logged in and kept it on", async () => {
    const yes = await mkPlayer({});
    const off = await mkPlayer({ club_night_reminders: false });
    const gone = await mkPlayer({ status: "deactivated" });
    const never = await mkPlayer({}, false);
    const audience = await reminderAudience();
    expect(audience).toContain(yes);
    for (const id of [off, gone, never]) expect(audience).not.toContain(id);
  });

  it("sends once, even when two runs overlap", async () => {
    const r = await Promise.all([sendClubNightReminder(now), sendClubNightReminder(now)]);
    expect(r.filter((x) => "sent" in x)).toHaveLength(1);
    expect(await sendClubNightReminder(now)).toEqual({ skipped: "already sent" });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.any(Array), expect.any(Function), { kind: "night", ttl: 7 * 3600 + 10 * 60, maxEmails: 60 });
  });

  it("does nothing on a skipped Monday, when off, or at another time", async () => {
    await db().from("club_night_skips").insert({ day: MONDAY });
    expect(await sendClubNightReminder(now)).toEqual({ skipped: "no CholeX night" });
    await db().from("club_night_skips").delete().eq("day", MONDAY);
    await db().from("club_night").update({ enabled: false }).eq("id", true);
    expect(await sendClubNightReminder(now)).toEqual({ skipped: "turned off" });
    expect(await sendClubNightReminder(new Date(`${MONDAY}T08:20:00Z`))).toEqual({ skipped: "not the time" });
    expect(notify).not.toHaveBeenCalled();
  });

  it("refuses skip days that aren't Mondays and early start times", async () => {
    expect((await db().from("club_night_skips").insert({ day: "2027-01-05" })).error).toBeTruthy();
    expect((await db().from("club_night").update({ start_time: "11:00" }).eq("id", true)).error).toBeTruthy();
  });
});
