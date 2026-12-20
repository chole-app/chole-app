import { describe, expect, it } from "vitest";
import { localizedPath, stripLocale } from "../src/lib/site";

describe("stripLocale", () => {
  it("strips /he and /en prefixes across paths, queries, and hashes", () => {
    expect(stripLocale("/")).toBe("/");
    expect(stripLocale("/en")).toBe("/");
    expect(stripLocale("/he")).toBe("/");
    expect(stripLocale("/matches")).toBe("/matches");
    expect(stripLocale("/en/matches")).toBe("/matches");
    expect(stripLocale("/he/matches")).toBe("/matches");
    expect(stripLocale("/today?d=2026-12-19")).toBe("/today?d=2026-12-19");
    expect(stripLocale("/en/today?d=2026-12-19")).toBe("/today?d=2026-12-19");
    expect(stripLocale("/en?inactive=1")).toBe("/?inactive=1");
    expect(stripLocale("/login?next=%2Fmatches%2F1")).toBe("/login?next=%2Fmatches%2F1");
    expect(stripLocale("/en#short")).toBe("/#short");
    expect(stripLocale("/english")).toBe("/english");
  });
});

describe("localizedPath", () => {
  it("prefixes English paths and leaves Hebrew paths unprefixed, idempotently", () => {
    const cases: [string, string, string][] = [
      ["/", "/", "/en"],
      ["/en", "/", "/en"],
      ["/he", "/", "/en"],
      ["/matches", "/matches", "/en/matches"],
      ["/en/matches", "/matches", "/en/matches"],
      ["/today?d=2026-12-19", "/today?d=2026-12-19", "/en/today?d=2026-12-19"],
      ["/en?inactive=1", "/?inactive=1", "/en?inactive=1"],
      ["/login?next=%2Fmatches%2F1", "/login?next=%2Fmatches%2F1", "/en/login?next=%2Fmatches%2F1"],
      ["/en#short", "/#short", "/en#short"],
      ["/english", "/english", "/en/english"],
    ];
    for (const [input, he, en] of cases) {
      expect(localizedPath("he", input), `he:${input}`).toBe(he);
      expect(localizedPath("en", input), `en:${input}`).toBe(en);
    }
  });
});
