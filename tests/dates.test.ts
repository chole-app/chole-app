import { describe, expect, it } from "vitest";
import { addDays, clubTime, daysBetween, isIsoDate, monthOf } from "@/lib/dates";

describe("dates", () => {
  it.each(["2026-12-17", "2024-02-29", "2000-01-01", "1970-01-01", "2026-01-31", "2026-12-31"])(
    "accepts valid date %s",
    (d) => expect(isIsoDate(d)).toBe(true),
  );

  it.each([
    "2026-02-29",
    "2026-02-31",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-99-99",
    "0050-01-01",
    "16/12/2026",
    "2026-1-5",
    "",
  ])("rejects impossible or malformed date %s", (d) => expect(isIsoDate(d)).toBe(false));

  it("computes addDays, daysBetween and monthOf", () => {
    expect(addDays("2026-12-17", -7)).toBe("2026-12-10");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(daysBetween("2026-12-10", "2026-12-17")).toBe(7);
    expect(daysBetween("2026-12-17", "2026-12-10")).toBe(-7);
    expect(monthOf("2026-12-17")).toBe("2026-12");
  });

  it("formats clubTime as 24-hour HH:MM in Asia/Jerusalem", () => {
    expect(clubTime("2026-12-21T17:05:30.000Z")).toBe("19:05");
    expect(clubTime("2026-07-02T17:28:29.018Z")).toBe("20:28");
    expect(clubTime("2026-12-20T22:00:00.000Z")).toBe("00:00");
  });
});
