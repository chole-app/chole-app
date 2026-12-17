"use client";

import dynamic from "next/dynamic";

// Recharts is the heaviest script on the profile page. The chart only draws in the browser anyway
// (ResponsiveContainer needs a measured size), so load it after the page instead of with it.
export const RatingChartLazy = dynamic(() => import("./rating-chart").then((m) => m.RatingChart), {
  ssr: false,
  loading: () => <div className="h-56 w-full" />,
});
