import { describe, expect, it } from "vitest";
import { isStartTime, reminderDay, secondsUntilStart, upcomingMondays } from "@/lib/club-night";

const at = (iso: string) => new Date(iso);

describe("CholeX night reminder time", () => {
  it("in winter only the 09:xx UTC run sends (11:xx at the club)", () => {
    expect(reminderDay(at("2027-01-04T08:00:00Z"))).toBeNull();
    expect(reminderDay(at("2027-01-04T08:59:59Z"))).toBeNull();
    expect(reminderDay(at("2027-01-04T09:00:00Z"))).toBe("2027-01-04");
    expect(reminderDay(at("2027-01-04T09:59:59Z"))).toBe("2027-01-04");
  });
  it("in summer the 08:xx UTC run sends, and 09:xx is the backup", () => {
    expect(reminderDay(at("2027-07-05T08:00:00Z"))).toBe("2027-07-05");
    expect(reminderDay(at("2027-07-05T09:59:00Z"))).toBe("2027-07-05");
    expect(reminderDay(at("2027-07-05T10:00:00Z"))).toBeNull();
  });
  it("never sends on another day", () => {
    expect(reminderDay(at("2027-01-05T09:30:00Z"))).toBeNull();
    expect(reminderDay(at("2027-01-03T09:30:00Z"))).toBeNull();
  });
  it("expires at the start time", () => {
    expect(secondsUntilStart(at("2027-01-04T09:30:00Z"), "18:30")).toBe(7 * 3600);
    expect(secondsUntilStart(at("2027-01-04T17:00:00Z"), "18:30")).toBe(0);
  });
  it("accepts start times after the sending hours only", () => {
    expect(["18:30", "14:00", "23:59"].every(isStartTime)).toBe(true);
    expect(["13:59", "24:00", "18:60", "8:30", "18:30:00", ""].some(isStartTime)).toBe(false);
  });
});

describe("upcoming Mondays", () => {
  const four = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"];
  it("lists the next four", () => {
    expect(upcomingMondays(at("2026-12-30T20:00:00Z"), null)).toEqual(four);
    expect(upcomingMondays(at("2027-01-03T20:00:00Z"), null)).toEqual(four);
  });
  it("keeps today until its reminder is sent or its time has passed", () => {
    expect(upcomingMondays(at("2027-01-04T07:00:00Z"), "2026-12-28")).toEqual(four);
    expect(upcomingMondays(at("2027-01-04T09:30:00Z"), "2027-01-04")[0]).toBe("2027-01-11");
    expect(upcomingMondays(at("2027-01-04T12:00:00Z"), null)[0]).toBe("2027-01-11");
  });
});
