"use client";

import { useRouter } from "next/navigation";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useT } from "./i18n-provider";

export interface ChartPoint {
  matchId: string;
  date: string; // YYYY-MM-DD
  rating: number;
  won: boolean;
  opponent: string;
}

/** Rating history. Forced LTR so time runs left→right even in Hebrew; labels stay localized. */
export function RatingChart({ points }: { points: ChartPoint[] }) {
  const { locale } = useT();
  const router = useRouter();
  const fmt = new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const label = (d: string) => fmt.format(new Date(`${d}T00:00:00Z`));
  const data = points.map((p, i) => ({ ...p, i, rating: Math.round(p.rating) }));
  const ratings = data.map((d) => d.rating);
  const lo = Math.floor((Math.min(...ratings) - 25) / 50) * 50;
  const hi = Math.ceil((Math.max(...ratings) + 25) / 50) * 50;

  return (
    <div dir="ltr" className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 0, left: -16 }}
          onClick={(e) => {
            const idx = Number((e as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex);
            if (Number.isFinite(idx) && data[idx]) router.push(`/matches/${data[idx].matchId}`);
          }}
        >
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="i"
            type="number"
            domain={[0, Math.max(1, data.length - 1)]}
            tickFormatter={(i: number) => (data[i] ? label(data[i].date) : "")}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            domain={[lo, hi]}
            tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <Tooltip
            cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              const p = active && payload?.[0]?.payload;
              if (!p) return null;
              return (
                <div className="rounded-md border bg-popover px-2 py-1 text-xs shadow" dir={locale === "he" ? "rtl" : "ltr"}>
                  <div className="font-semibold tabular-nums">{p.rating}</div>
                  <div className="text-muted-foreground">
                    {label(p.date)} · {p.won ? "✓" : "✗"} {p.opponent}
                  </div>
                </div>
              );
            }}
          />
          <Line
            type="monotone"
            dataKey="rating"
            stroke="var(--accent)"
            strokeWidth={2}
            dot={data.length <= 40 ? { r: 2.5, fill: "var(--accent)" } : false}
            activeDot={{ r: 5 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
