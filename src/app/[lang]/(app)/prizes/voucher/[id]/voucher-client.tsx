"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { CLUB_TZ } from "@/lib/dates";

const everySecond = (cb: () => void) => {
  const id = setInterval(cb, 1000);
  return () => clearInterval(id);
};
const nowSeconds = () => Math.floor(Date.now() / 1000);
const noClock = () => null;

const hms = new Intl.DateTimeFormat("en-GB", {
  timeZone: CLUB_TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** A running clock: a screenshot of the voucher stands still. */
export function VoucherClock({ label }: { label: string }) {
  const now = useSyncExternalStore(everySecond, nowSeconds, noClock);
  return (
    <div className="rounded-xl bg-secondary px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p dir="ltr" className="text-2xl font-bold tabular-nums">
        {now === null ? "--:--:--" : hms.format(now * 1000)}
      </p>
    </div>
  );
}

const REFRESH_MS = 5000;

/** While the voucher waits: shows "Delivered" soon after the staff mark it, without reloading. */
export function VoucherRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const id = setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return null;
}
