import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { describe, expect, it, vi } from "vitest";
import { RELOAD_COOLDOWN_MS, reloadIfStaleAction, runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import { dictFor } from "@/lib/i18n";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("reloadIfStaleAction", () => {
  it("reloads on UnrecognizedActionError and respects the cooldown", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    const err = new UnrecognizedActionError("Server Action not found");

    expect(reloadIfStaleAction(err, { now: 1_000, storage, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Within cooldown: skip reload to avoid reload loops.
    expect(reloadIfStaleAction(err, { now: 1_000 + RELOAD_COOLDOWN_MS - 1, storage, reload })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // After cooldown expires: allow reload again.
    expect(reloadIfStaleAction(err, { now: 1_000 + RELOAD_COOLDOWN_MS, storage, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("ignores ordinary errors", () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    expect(reloadIfStaleAction(new Error("boom"), { now: 1_000, storage, reload })).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("still reloads when storage throws", () => {
    const reload = vi.fn();
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(reloadIfStaleAction(new UnrecognizedActionError("stale"), { now: 1_000, storage, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("runAction", () => {
  it("returns ok and error ActionResults unchanged", async () => {
    expect(await runAction(async () => ({ ok: true as const, data: { id: "abc" } }))).toEqual({
      ok: true,
      data: { id: "abc" },
    });
    expect(await runAction(async () => ({ ok: false as const, error: "already_updated" }))).toEqual({
      ok: false,
      error: "already_updated",
    });
  });

  it("reloads and returns null on UnrecognizedActionError", async () => {
    const storage = memoryStorage();
    const reload = vi.fn();
    const res = await runAction(
      async () => {
        throw new UnrecognizedActionError("stale");
      },
      { now: 5_000, storage, reload },
    );
    expect(res).toBeNull();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("maps ordinary thrown errors to unknown", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await runAction(async () => {
        throw new Error("network down");
      });
      expect(res).toEqual({ ok: false, error: "unknown" });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("rethrows Next.js control-flow errors with a digest", async () => {
    const redirectErr = Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;push;/en;307;" });
    await expect(
      runAction(async () => {
        throw redirectErr;
      }),
    ).rejects.toBe(redirectErr);
  });
});

describe("errorText", () => {
  for (const locale of ["en", "he"] as const) {
    it(`maps key error codes in ${locale}`, () => {
      const t = dictFor(locale);
      expect(errorText(t, "not_logged_in")).toBe(t.common.sessionExpired);
      expect(errorText(t, "deactivated")).toBe(t.login.deactivated);
      expect(errorText(t, "already_updated")).toBe(t.common.alreadyUpdated);
      expect(errorText(t, "self_match")).toBe(t.log.errors.self_match);
      expect(errorText(t, "something_unknown")).toBe(t.common.error);
    });
  }
});
