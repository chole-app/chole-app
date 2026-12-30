import { describe, expect, it } from "vitest";
import { disputeDeadline, type DisputeState } from "@/lib/dispute";

const now = new Date("2026-12-30T12:00:00Z");
const m = (patch: Partial<DisputeState>): DisputeState => ({
  status: "confirmed",
  confirmSource: "opponent",
  autoConfirmAt: "2026-12-29T16:00:00Z",
  confirmedAt: "2026-12-29T12:00:00Z",
  disputedAt: null,
  ...patch,
});

describe("disputeDeadline", () => {
  it("runs from the confirmation", () => {
    expect(disputeDeadline(m({}), 48, now)).toBe("2026-12-31T12:00:00.000Z");
    expect(disputeDeadline(m({}), 24, now)).toBeNull();
    expect(disputeDeadline(m({}), 0, now)).toBeNull();
  });
  it("runs from auto_confirm_at for auto-confirmed matches, finalized or not", () => {
    const end = "2026-12-31T16:00:00.000Z";
    expect(disputeDeadline(m({ confirmSource: "auto_24h", confirmedAt: "2026-12-30T03:00:00Z" }), 48, now)).toBe(end);
    expect(disputeDeadline(m({ status: "pending", confirmSource: null, confirmedAt: null }), 48, now)).toBe(end);
  });
  it("is closed while waiting for the opponent, after a dispute, and for other statuses", () => {
    expect(disputeDeadline(m({ status: "pending", confirmedAt: null, autoConfirmAt: "2026-12-30T13:00:00Z" }), 48, now)).toBeNull();
    expect(disputeDeadline(m({ disputedAt: "2026-12-29T13:00:00Z" }), 48, now)).toBeNull();
    for (const status of ["disputed", "voided", "cancelled"]) expect(disputeDeadline(m({ status }), 48, now)).toBeNull();
  });
});
