import { describe, expect, it } from "vitest";
import { CLUB_DETAIL_KEYS, type ClubDetails } from "../src/lib/club-details";
import { appTerms, privacyPolicy } from "../src/lib/legal";
import { prizeTerms } from "../src/lib/prize-terms";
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

describe("club details on the legal pages", () => {
  const empty = Object.fromEntries(CLUB_DETAIL_KEYS.map((k) => [k, ""])) as ClubDetails;
  const all = (club: ClubDetails) =>
    (["he", "en"] as const).flatMap((l) =>
      [appTerms(l, { club, prizes: true }), privacyPolicy(l, { club, prizes: true }), prizeTerms(l, 48, club)].map((d) => JSON.stringify(d)),
    );

  it("shows what the club entered and leaves empty fields out", () => {
    const club = { ...empty, business_name_he: "עסק לדוגמה", email: "club@example.com" };
    for (const text of all(club)) {
      expect(text).toContain("עסק לדוגמה");
      expect(text).toContain("club@example.com");
      expect(text).not.toMatch(/business number|מספר עוסק|address:|כתובת:|club staff[^"]*phone|להתקשר/);
    }
    for (const text of all(empty)) expect(text).not.toMatch(/undefined|business name|שם העסק|example\.com/);
  });

  it("mentions the prizes in the app's terms only once they are public", () => {
    for (const l of ["he", "en"] as const)
      for (const doc of [appTerms, privacyPolicy]) {
        expect(JSON.stringify(doc(l, { club: empty, prizes: false }))).not.toMatch(/prize|פרסים/i);
        expect(JSON.stringify(doc(l, { club: empty, prizes: true }))).toMatch(/prize|פרסים/i);
      }
  });

  it("tells only club staff that staff can't redeem prizes", () => {
    for (const l of ["he", "en"] as const) {
      const note = /Club staff can't redeem|צוות המועדון לא מממש/;
      expect(JSON.stringify(prizeTerms(l, 48, empty))).not.toMatch(note);
      expect(JSON.stringify(prizeTerms(l, 48, empty, true))).toMatch(note);
    }
  });
});
