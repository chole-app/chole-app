import { describe, expect, it } from "vitest";
import { dictFor } from "@/lib/i18n";

describe("auto-confirm countdown", () => {
  it("leaves out the hours under an hour", () => {
    expect(dictFor("en").matches.autoConfirmIn(0, 17)).toBe("Auto-confirms in 17m");
    expect(dictFor("he").matches.autoConfirmIn(0, 17)).toBe("אישור אוטומטי בעוד 17 ד׳");
  });
  it("keeps them from an hour on", () => {
    expect(dictFor("en").matches.autoConfirmIn(1, 5)).toBe("Auto-confirms in 1h 5m");
    expect(dictFor("he").matches.autoConfirmIn(1, 5)).toBe("אישור אוטומטי בעוד 1 ש׳ 5 ד׳");
  });
});
