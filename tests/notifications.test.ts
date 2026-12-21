import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email-template";
import { dictFor, formatDay } from "@/lib/i18n";
import { inWarningWindow } from "@/server/inactivity";
import { checkUnsubscribeToken, unsubscribeToken } from "@/server/email";

const base = {
  url: "https://chole.club/he/matches/1",
  cta: "x",
  footer: "f",
  unsubscribeLabel: "u",
  unsubscribeUrl: "https://chole.club/he/unsubscribe?p=1&t=2",
  siteUrl: "https://chole.club",
};

describe("notification email", () => {
  it("is right-to-left in Hebrew and left-to-right in English", () => {
    const he = renderEmail({ ...base, lang: "he", title: "שלום" });
    expect(he.html).toContain('<html lang="he" dir="rtl">');
    expect(he.html).toContain("text-align:right");
    const en = renderEmail({ ...base, lang: "en", title: "Hi" });
    expect(en.html).toContain('<html lang="en" dir="ltr">');
    expect(en.html).toContain("text-align:left");
  });

  it("escapes player-written text and keeps the subject plain", () => {
    const r = renderEmail({ ...base, lang: "en", title: "Tom <b>&</b>", body: 'say "hi"' });
    expect(r.subject).toBe("Tom <b>&</b>");
    expect(r.html).toContain("Tom &lt;b&gt;&amp;&lt;/b&gt;");
    expect(r.html).toContain("say &quot;hi&quot;");
    expect(r.html).toContain("&amp;t=2");
    expect(r.text).toContain("https://chole.club/he/unsubscribe?p=1&t=2");
  });

  it("strips trailing slashes and escapes siteUrl in the logo src", () => {
    const r = renderEmail({ ...base, lang: "en", title: "Hi", siteUrl: 'https://chole.club/"x/' });
    expect(r.html).not.toContain('"x//icon-192.png');
    expect(r.html).toContain('src="https://chole.club/&quot;x/icon-192.png"');
    const r2 = renderEmail({ ...base, lang: "en", title: "Hi", siteUrl: "https://chole.club///" });
    expect(r2.html).toContain('src="https://chole.club/icon-192.png"');
  });
});

describe("dates in notifications", () => {
  it("formats a day in each language", () => {
    expect(formatDay(dictFor("en"), "2027-02-03")).toBe("3 February");
    expect(formatDay(dictFor("he"), "2027-02-03")).toBe("3 בפברואר");
  });
});

describe("confirm window copy", () => {
  it("formats 1, 2, and 4 hours in English and Hebrew", () => {
    const en = dictFor("en");
    expect(en.log.loggedBody("Dan", 1)).toBe("Dan has 1 hour to confirm or dispute.");
    expect(en.log.loggedBody("Dan", 2)).toBe("Dan has 2 hours to confirm or dispute.");
    expect(en.log.loggedBody("Dan", 4)).toBe("Dan has 4 hours to confirm or dispute.");
    expect(en.push.matchLoggedBody("1-3", 1)).toBe("1-3 — confirm or dispute within 1 hour");
    expect(en.push.matchLoggedBody("3-1", 2)).toBe("3-1 — confirm or dispute within 2 hours");
    expect(en.push.matchLoggedBody("1-3", 4)).toBe("1-3 — confirm or dispute within 4 hours");

    const he = dictFor("he");
    expect(he.log.loggedBody("דן", 1)).toBe("לדן יש שעה לאשר או לערער.");
    expect(he.log.loggedBody("דן", 2)).toBe("לדן יש שעתיים לאשר או לערער.");
    expect(he.log.loggedBody("דן", 4)).toBe("לדן יש 4 שעות לאשר או לערער.");
    expect(he.push.matchLoggedBody("1-3", 1)).toBe("1-3 — אשרו או ערערו תוך שעה");
    expect(he.push.matchLoggedBody("3-1", 2)).toBe("3-1 — אשרו או ערערו תוך שעתיים");
    expect(he.push.matchLoggedBody("1-3", 4)).toBe("1-3 — אשרו או ערערו תוך 4 שעות");
  });
});

describe("inactivity warning window", () => {
  it("covers the last week before day 60 only", () => {
    expect(inWarningWindow(52)).toBe(false);
    expect(inWarningWindow(53)).toBe(true);
    expect(inWarningWindow(60)).toBe(true);
    expect(inWarningWindow(61)).toBe(false);
    // the club's own setting
    expect(inWarningWindow(22, 30)).toBe(false);
    expect(inWarningWindow(23, 30)).toBe(true);
    expect(inWarningWindow(31, 30)).toBe(false);
  });
});

describe("unsubscribe token", () => {
  it("accepts only the token for that player", () => {
    process.env.EMAIL_TOKEN_SECRET ??= "test-secret";
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    expect(checkUnsubscribeToken(a, unsubscribeToken(a))).toBe(true);
    expect(checkUnsubscribeToken(b, unsubscribeToken(a))).toBe(false);
    expect(checkUnsubscribeToken(a, "")).toBe(false);
  });

  it("keeps admin-alert links and notification links apart", () => {
    process.env.EMAIL_TOKEN_SECRET ??= "test-secret";
    const a = "11111111-1111-1111-1111-111111111111";
    expect(checkUnsubscribeToken(a, unsubscribeToken(a, "admin"), "admin")).toBe(true);
    expect(checkUnsubscribeToken(a, unsubscribeToken(a, "admin"))).toBe(false);
    expect(checkUnsubscribeToken(a, unsubscribeToken(a), "admin")).toBe(false);
    expect(checkUnsubscribeToken(a, unsubscribeToken(a, "admin"), "matches")).toBe(false);
    expect(checkUnsubscribeToken(a, unsubscribeToken(a, "matches"), "matches")).toBe(true);
  });
});
