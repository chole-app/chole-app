import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email-template";
import { followNotices } from "@/lib/follow-notices";
import { checkUnfollowToken, unfollowUrl } from "@/server/email";

const m = { a: "A", b: "B", setsA: 1, setsB: 3 }; // B won
const f = (followerId: string, followedId: string) => ({ followerId, followedId });

describe("followNotices", () => {
  it("tells the winner's followers about a win and the loser's about a loss", () => {
    expect(followNotices(m, [f("x", "B"), f("y", "A")])).toEqual([
      { about: "B", opponent: "A", won: true, recipients: ["x"] },
      { about: "A", opponent: "B", won: false, recipients: ["y"] },
    ]);
  });
  it("sends one message to someone who follows both", () => {
    expect(followNotices(m, [f("x", "A"), f("x", "B")])).toEqual([{ about: "B", opponent: "A", won: true, recipients: ["x"] }]);
  });
  it("never tells the two players about their own match", () => {
    expect(followNotices(m, [f("A", "B"), f("B", "A")])).toEqual([]);
  });
  it("ignores follows of other players", () => {
    expect(followNotices(m, [f("x", "C")])).toEqual([]);
  });
});

describe("unfollow link", () => {
  it("only works for the pair it was made for", () => {
    process.env.EMAIL_TOKEN_SECRET ??= "test";
    const token = new URL(unfollowUrl("me", "them", "en")).searchParams.get("t")!;
    expect(checkUnfollowToken("me", "them", token)).toBe(true);
    expect(checkUnfollowToken("them", "me", token)).toBe(false);
    expect(checkUnfollowToken("me", "other", token)).toBe(false);
    expect(checkUnfollowToken("me", "them", "")).toBe(false);
  });
  it("is in the email next to the unsubscribe link", () => {
    const r = renderEmail({ lang: "en", title: "t", url: "u", cta: "c", footer: "why", footerLink: { label: "Unfollow <N>", url: "https://x/?a=1&b=2" }, unsubscribeLabel: "stop", unsubscribeUrl: "s", siteUrl: "https://x" });
    expect(r.html).toContain('<a href="https://x/?a=1&amp;b=2" style="color:#777;">Unfollow &lt;N&gt;</a>');
    expect(r.text).toContain("Unfollow <N>: https://x/?a=1&b=2");
  });
});
