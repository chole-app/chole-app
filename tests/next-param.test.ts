import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/next-param";

describe("safeNext (?next= is same-site only)", () => {
  it.each(["/", "/matches/123", "/en/matches/123", "/players/abc?x=1", "%2Fmatches%2F1"])("keeps %s", (s) => {
    expect(safeNext(s)).toBe(decodeURIComponent(s));
  });
  it.each([
    "//evil.com",
    "https://evil.com",
    "/\\evil.com",
    "\\\\evil.com",
    "javascript:alert(1)",
    "/javascript:alert(1)",
    "%2F%2Fevil.com",
    "evil.com",
    "",
    null,
    undefined,
    "/login",
    "/login?next=%2F",
    "/en/login",
    "/he/login",
    "/en/login?next=/",
    "/he/login?error=deactivated",
    "/x\nSet-Cookie:a",
    "%E0%A4%A",
  ])("rejects %s", (s) => {
    expect(safeNext(s as string)).toBe("/");
  });
});
