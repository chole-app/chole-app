import { describe, expect, it } from "vitest";
import {
  applyIdleDays,
  initialGlicko,
  SCALE,
  toRating,
  toRd,
  update,
} from "@/lib/rating/glicko2";

describe("glicko2.update", () => {
  it("fresh player beating a fresh player gains about 162 and RD drops to about 290", () => {
    const a = initialGlicko();
    const next = update(a, initialGlicko(), 1);
    expect(toRating(next)).toBeCloseTo(1662.3, 1);
    expect(toRd(next)).toBeCloseTo(290.3, 1);
  });

  it("is symmetric for a win and a loss between equal players", () => {
    const w = update(initialGlicko(), initialGlicko(), 1);
    const l = update(initialGlicko(), initialGlicko(), 0);
    expect(toRating(w) - 1500).toBeCloseTo(1500 - toRating(l), 6);
  });

  it("an upset moves ratings more than an expected win", () => {
    const strong = { mu: 300 / SCALE, phi: 60 / SCALE, sigma: 0.06 };
    const weak = { mu: -300 / SCALE, phi: 60 / SCALE, sigma: 0.06 };
    const expectedGain = toRating(update(strong, weak, 1)) - toRating(strong);
    const upsetGain = toRating(update(weak, strong, 1)) - toRating(weak);
    expect(upsetGain).toBeGreaterThan(expectedGain * 5);
  });

  it("a newcomer (RD 350) moves much more than an established player (RD 60)", () => {
    const newcomer = initialGlicko();
    const established = { mu: 0, phi: 60 / SCALE, sigma: 0.06 };
    const opp = { mu: 0, phi: 60 / SCALE, sigma: 0.06 };
    const dn = toRating(update(newcomer, opp, 1)) - 1500;
    const de = toRating(update(established, opp, 1)) - 1500;
    expect(dn).toBeGreaterThan(de * 5);
  });
});

describe("glicko2.applyIdleDays (internal scale: phi = RD / 173.7178)", () => {
  const rd60 = { mu: 0, phi: 60 / SCALE, sigma: 0.06 };

  it("RD 60 grows to about 80 after 30 idle days and about 210 after a year", () => {
    expect(toRd(applyIdleDays(rd60, 30))).toBeCloseTo(82.8, 0);
    expect(toRd(applyIdleDays(rd60, 365))).toBeCloseTo(208, 0);
  });

  it("never exceeds RD 350, ignores negative days and never changes the rating", () => {
    expect(toRd(applyIdleDays(rd60, 100_000))).toBeCloseTo(350, 6);
    expect(applyIdleDays(rd60, -5)).toEqual(rd60);
    expect(applyIdleDays(rd60, 400).mu).toBe(0);
  });
});
