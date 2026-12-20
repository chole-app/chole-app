"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { localizedPath } from "@/lib/site";
import { AppLink } from "./app-link";
import { useT } from "./i18n-provider";

export interface ChartPoint {
  matchId: string;
  date: string; // YYYY-MM-DD
  rating: number;
  won: boolean;
  opponent: string;
}

const FMT: Record<string, Intl.DateTimeFormat> = {};
const fmtFor = (locale: string) =>
  (FMT[locale] ??= new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }));

/** Up to 5 round ticks (every 50, 100, 200…) between lo and hi. */
function yTicks(lo: number, hi: number): number[] {
  const step = [50, 100, 200, 250, 500, 1000].find((s) => (hi - lo) / s <= 5) ?? 1000;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

/** Smooth line through the points that never overshoots them (monotone cubic, as most chart libraries draw). */
function monotonePath(pts: [number, number][]): string {
  const n = pts.length;
  if (n < 2) return "";
  if (n === 2) return `M${pts[0][0]},${pts[0][1]}L${pts[1][0]},${pts[1][1]}`;
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const s = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / dx[i]);
  const m = pts.map((_, i) => {
    if (i === 0) return s[0];
    if (i === n - 1) return s[n - 2];
    if (s[i - 1] * s[i] <= 0) return 0;
    return (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / s[i - 1] + (dx[i] + 2 * dx[i - 1]) / s[i]);
  });
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return d;
}

/**
 * Rating history: a plain SVG drawn on the server (no chart library, nothing to wait for). Forced LTR so time
 * runs left→right even in Hebrew; labels stay localized. Hover or drag shows a point; a tap opens its match.
 */
export function RatingChart({ points }: { points: ChartPoint[] }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [active, setActive] = useState<number | null>(null);
  const gestureRef = useRef<{ x: number; y: number; idx: number; wasActive: boolean; moved: boolean; type: string } | null>(null);
  const pointerDownRef = useRef(false);
  const label = (d: string) => fmtFor(locale).format(new Date(`${d}T00:00:00Z`));

  const data = points.map((p) => ({ ...p, rating: Math.round(p.rating) }));
  const n = data.length;
  const ratings = data.map((d) => d.rating);
  const lo = Math.floor((Math.min(...ratings) - 25) / 50) * 50;
  const hi = Math.ceil((Math.max(...ratings) + 25) / 50) * 50;
  const ticks = yTicks(lo, hi);
  // Positions in percent of the plot area (the SVG stretches to it; strokes keep their width).
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (r: number) => ((hi - r) / (hi - lo)) * 100;
  const line = monotonePath(data.map((d, i) => [x(i), y(d.rating)]));
  // Four date labels fit a phone even with Hebrew month names (five overlapped).
  const nx = Math.min(n, 4);
  const xTickIdx = [...new Set(Array.from({ length: nx }, (_, k) => Math.round((k * (n - 1)) / Math.max(1, nx - 1))))];

  const indexAt = (e: React.PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    return Math.round(f * (n - 1));
  };
  const a = active != null ? data[active] : null;

  return (
    <div dir="ltr" className="relative h-56 w-full select-none text-[11px] text-muted-foreground" role="img" aria-label={t.profile.history}>
      {/* Y axis labels */}
      {ticks.map((v) => (
        <span key={v} className="absolute left-0 w-9 -translate-y-1/2 text-right tabular-nums" style={{ top: `calc(0.5rem + (100% - 2rem) * ${y(v) / 100})` }}>
          {v}
        </span>
      ))}
      {/* X axis labels */}
      <div className="absolute bottom-0 left-11 right-2 h-5">
        {xTickIdx.map((i, k) => (
          <span
            key={i}
            className="absolute top-1 whitespace-nowrap"
            style={{
              left: `${x(i)}%`,
              transform: k === 0 && xTickIdx.length > 1 ? "none" : k === xTickIdx.length - 1 && xTickIdx.length > 1 ? "translateX(-100%)" : "translateX(-50%)",
            }}
          >
            {label(data[i].date)}
          </span>
        ))}
      </div>

      {/* Plot area */}
      <div
        className="absolute top-2 right-2 bottom-6 left-11 cursor-pointer touch-pan-y"
        onPointerDown={(e) => {
          const idx = indexAt(e);
          pointerDownRef.current = true;
          gestureRef.current = { x: e.clientX, y: e.clientY, idx, wasActive: active === idx, moved: false, type: e.pointerType };
          setActive(idx);
        }}
        onPointerMove={(e) => {
          const g = gestureRef.current;
          if (g && (Math.abs(e.clientX - g.x) > 8 || Math.abs(e.clientY - g.y) > 8)) g.moved = true;
          if (e.pointerType === "mouse" || e.buttons > 0 || pointerDownRef.current) setActive(indexAt(e));
        }}
        onPointerUp={() => {
          pointerDownRef.current = false;
        }}
        onPointerCancel={() => {
          pointerDownRef.current = false;
          gestureRef.current = null;
        }}
        onPointerLeave={(e) => {
          pointerDownRef.current = false;
          if (e.pointerType === "mouse") setActive(null);
        }}
        onClick={(e) => {
          const g = gestureRef.current;
          gestureRef.current = null;
          if (g?.moved) return;
          if (g && g.type !== "mouse" && !g.wasActive) return;
          router.push(localizedPath(locale, `/matches/${data[indexAt(e)].matchId}`));
        }}
      >
        <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {ticks.map((v) => (
            <line key={v} x1={0} x2={100} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          ))}
          {a && (
            <line x1={x(active!)} x2={x(active!)} y1={0} y2={100} stroke="var(--muted-foreground)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          )}
          <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {/* Dots as HTML so they stay round however the SVG stretches. */}
        {n <= 40 &&
          data.map((d, i) => (
            <span
              key={d.matchId}
              className="absolute size-[5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
              style={{ left: `${x(i)}%`, top: `${y(d.rating)}%` }}
            />
          ))}
        {a && (
          <>
            <span
              className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-accent"
              style={{ left: `${x(active!)}%`, top: `${y(a.rating)}%` }}
            />
            <AppLink
              href={`/matches/${a.matchId}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="absolute z-10 max-w-[200px] whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow"
              dir={locale === "he" ? "rtl" : "ltr"}
              style={{
                left: `${x(active!)}%`,
                top: `${y(a.rating)}%`,
                transform: `translate(${x(active!) < 30 ? "8px" : x(active!) > 70 ? "calc(-100% - 8px)" : "-50%"}, ${y(a.rating) < 40 ? "12px" : "calc(-100% - 12px)"})`,
              }}
            >
              <div className="font-semibold tabular-nums">{a.rating}</div>
              <div className="truncate text-muted-foreground">
                {label(a.date)} · {a.won ? "✓" : "✗"} {a.opponent}
              </div>
            </AppLink>
          </>
        )}
      </div>
    </div>
  );
}
