import { describe, expect, it } from "vitest";
import { decodeDraft, encodeDraft, type DraftScore } from "@/lib/log-draft";

const defaults = { bestOf: 5 as const, today: "2026-12-17" };
const params = (r: Record<string, string | null>) => (k: string) => r[k] ?? null;

describe("log draft in the URL", () => {
  it("round-trips a full draft", () => {
    const v: DraftScore = {
      bestOf: 5,
      score: [3, 1],
      games: [
        { me: "11", opp: "9" },
        { me: "8", opp: "11" },
        { me: "11", opp: "" },
        { me: "", opp: "" },
      ],
      showGames: true,
      playedOn: "2026-12-15",
    };
    expect(decodeDraft(params(encodeDraft(v, defaults)), defaults)).toEqual(v);
  });

  it("leaves defaults out of the URL", () => {
    const enc = encodeDraft({ bestOf: 5, score: null, games: [], showGames: false, playedOn: "2026-12-17" }, defaults);
    expect(Object.values(enc).every((x) => x === null)).toBe(true);
  });

  it("falls back on bad or impossible values", () => {
    const d = decodeDraft(params({ bo: "9", s: "3-3", d: "2027-01-01", g: "<script>-1", gs: "1" }), defaults);
    expect(d).toEqual({ bestOf: 5, score: null, games: [], showGames: false, playedOn: "2026-12-17" });
    expect(decodeDraft(params({ d: "2026-02-31" }), defaults).playedOn).toBe("2026-12-17");
    expect(decodeDraft(params({ d: "2026-12-09" }), defaults).playedOn).toBe("2026-12-17");
    expect(decodeDraft(params({ d: "2026-12-10" }), defaults).playedOn).toBe("2026-12-10");
  });

  it("keeps a best-of-3 score and sizes games to it", () => {
    const d = decodeDraft(params({ bo: "3", s: "1-2", g: "11-5" }), defaults);
    expect(d.score).toEqual([1, 2]);
    expect(d.games).toEqual([{ me: "11", opp: "5" }, { me: "", opp: "" }, { me: "", opp: "" }]);
  });
});
