import { describe, expect, it } from "vitest";
import {
  formatPhoneLocal,
  fromMobileRest,
  isMobileOrEmpty,
  mobileRest,
  normalizeEmail,
  normalizePhone,
  parseCsv,
} from "@/lib/contact";

describe("normalizePhone (to E.164)", () => {
  it.each([
    ["050-123-4567", "+972501234567"],
    ["0501234567", "+972501234567"],
    ["+972 50 123 4567", "+972501234567"],
    ["972501234567", "+972501234567"],
    ["00972501234567", "+972501234567"],
    ["+1 (415) 555-2671", "+14155552671"],
  ])("%s -> %s", (raw, out) => expect(normalizePhone(raw)).toBe(out));
  it.each([
    ["03-1234567", "+97231234567"],
    ["072-1234567", "+972721234567"],
  ])("landline/VoIP %s -> %s", (raw, out) =>
    expect(normalizePhone(raw)).toBe(out),
  );
  it.each([
    "",
    "abc",
    "12",
    "+0123456789",
    "05",
    "050123456",
    "05012345678",
    "0601234567",
  ])("rejects %s", (raw) => expect(normalizePhone(raw)).toBeNull());
});

it.each([
  ["+972546336735", "054-6336735"],
  ["+97231234567", "03-1234567"],
  ["+14155552671", "+14155552671"],
  [null, ""],
])("formatPhoneLocal %s -> %s", (e164, out) =>
  expect(formatPhoneLocal(e164)).toBe(out),
);

it("normalizes emails to lowercase without spaces", () => {
  expect(normalizeEmail("  Jane.Doe@Example.COM ")).toBe(
    "jane.doe@example.com",
  );
});

it("parses roster.csv style CSV with BOM, quotes and Hebrew", () => {
  const csv =
    '﻿legacy_id,name_en,name_he\r\nM1,"Doe, John",ג׳ון\r\nM2,"Say ""hi""",\r\n';
  expect(parseCsv(csv)).toEqual([
    { legacy_id: "M1", name_en: "Doe, John", name_he: "ג׳ון" },
    { legacy_id: "M2", name_en: 'Say "hi"', name_he: "" },
  ]);
});

describe("phone field with a fixed 05", () => {
  it.each([
    ["", ""],
    ["054-6336735", "4-6336735"],
    ["0546336735", "4-6336735"],
    ["+972546336735", "4-6336735"],
    ["054", "4"],
  ])("shows %s as %s after the prefix", (value, rest) => {
    expect(mobileRest(value)).toBe(rest);
  });

  it.each([
    ["", ""],
    ["4", "054"],
    ["46336735", "054-6336735"],
    ["4-6336735", "054-6336735"],
    ["4633673599", "054-6336735"],
    ["054-6336735", "054-6336735"],
    ["+972 54-633-6735", "054-6336735"],
  ])("turns typed %s into %s", (typed, value) => {
    expect(fromMobileRest(typed)).toBe(value);
  });

  it("keeps the prefix out of reach: a full number round-trips and validates", () => {
    expect(normalizePhone(fromMobileRest(mobileRest("054-6336735")))).toBe("+972546336735");
    expect(normalizePhone(fromMobileRest("4-633673"))).toBeNull();
  });

  it("uses a plain field for numbers that aren't Israeli mobiles", () => {
    expect(isMobileOrEmpty("03-1234567")).toBe(false);
    expect(isMobileOrEmpty("+12025550123")).toBe(false);
    expect(isMobileOrEmpty("054-6336735")).toBe(true);
  });
});
