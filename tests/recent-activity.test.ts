import { describe, expect, it } from "vitest";
import { type ActivityMatch, recentActivity } from "@/lib/recent-activity";

const match = (patch: Partial<ActivityMatch> = {}): ActivityMatch => ({
  playerA: "a",
  playerB: "b",
  submittedBy: "a",
  createdAt: "2026-12-10T10:00:00Z",
  confirmSource: null,
  confirmedAt: null,
  ...patch,
});
const login = (confirmedAt: string | null, lastSignInAt = confirmedAt) => new Map([["u", { confirmedAt, lastSignInAt }]]);
const player = (createdAt: string) => [{ id: "a", authUserId: "u", createdAt }];

describe("recentActivity", () => {
  it("leaves out players who never logged in or did anything", () => {
    expect(recentActivity([{ id: "a", authUserId: null, createdAt: "2026-12-01T00:00:00Z" }], new Map(), [])).toEqual({});
    expect(recentActivity(player("2026-12-01T00:00:00Z"), login(null), [])).toEqual({});
  });

  it("tells a sign-up from the first login of an existing player", () => {
    expect(recentActivity(player("2026-12-05T10:01:00Z"), login("2026-12-05T10:00:00Z"), []).a).toEqual({ kind: "signup", at: "2026-12-05T10:01:00Z" });
    expect(recentActivity(player("2026-12-01T00:00:00Z"), login("2026-12-05T10:00:00Z", "2026-12-05T10:00:01Z"), []).a).toEqual({
      kind: "first_login",
      at: "2026-12-05T10:00:00Z",
    });
  });

  it("shows a later login as a login", () => {
    expect(recentActivity(player("2026-12-01T00:00:00Z"), login("2026-12-05T10:00:00Z", "2026-12-08T10:00:00Z"), []).a.kind).toBe("login");
  });

  it("counts a logged match for whoever logged it, not for the opponent", () => {
    expect(recentActivity([], new Map(), [match()])).toEqual({ a: { kind: "logged", at: "2026-12-10T10:00:00Z" } });
  });

  it("counts the opponent's own confirmation, not an automatic one", () => {
    const confirmedAt = "2026-12-10T12:00:00Z";
    expect(recentActivity([], new Map(), [match({ confirmSource: "opponent", confirmedAt })]).b).toEqual({ kind: "confirmed", at: confirmedAt });
    expect(recentActivity([], new Map(), [match({ confirmSource: "auto_24h", confirmedAt })]).b).toBeUndefined();
  });

  it("keeps the latest, comparing times and not their text", () => {
    const older = match({ createdAt: "2026-12-10T11:30:00+02:00" });
    const newer = match({ createdAt: "2026-12-10T10:00:00.5+00:00" });
    expect(recentActivity([], new Map(), [newer, older]).a.at).toBe(newer.createdAt);
  });
});
